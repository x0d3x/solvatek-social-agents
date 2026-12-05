import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { _vaciarMemoria } from "../src/almacen.js";
import { _vaciarErrores, registrarError } from "../src/errores.js";
import { _vaciarLog, registrarLog, listarLog, ocultarCampos, MAX_LOG } from "../src/log.js";

beforeEach(() => { _vaciarMemoria(); _vaciarErrores(); _vaciarLog(); });

const kvFalso = () => {
  const kv = new Map();
  return { kv, env: { CONTROL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } } };
};
const post = (env, ruta, cuerpo) => worker.fetch(new Request("http://local" + ruta, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }), env);
const leerLog = async (env, tipo) => (await (await worker.fetch(new Request("http://local/api/log" + (tipo ? "?tipo=" + tipo : "")), env)).json()).registros;

test("API: un prompt nuevo se guarda sin activarse y se elige cuál se usa", async () => {
  const { kv, env } = kvFalso();
  const prompts = async () => (await (await worker.fetch(new Request("http://local/api/agentes/prompts"), env)).json());
  const red = async () => (await prompts()).agentes.find((a) => a.id === "redactor");
  const antes = await red();
  assert.equal(antes.promptActivo, "original");
  assert.deepEqual(antes.versiones, []);
  assert.equal((await post(env, "/api/agente/prompt", { id: "no-existe", texto: "x" })).status, 400);
  assert.equal((await post(env, "/api/agente/prompt", { id: "redactor", texto: "" })).status, 400);
  assert.equal((await post(env, "/api/agente/prompt", { id: "redactor", texto: antes.promptBase })).status, 400, "igual al original");
  assert.equal((await post(env, "/api/agente/prompt", { id: "redactor", texto: "x".repeat(8001) })).status, 400);
  const r = await (await post(env, "/api/agente/prompt", { id: "redactor", texto: "Escribe corto y cercano.", nombre: "Cercano" })).json();
  assert.equal(r.ok, true);
  let a = await red();
  assert.equal(a.promptActivo, "original", "guardar no lo activa");
  assert.equal(a.versiones.length, 1);
  assert.equal(a.versiones[0].nombre, "Cercano");
  assert.equal((await post(env, "/api/agente/prompt", { id: "redactor", texto: "Escribe corto y cercano." })).status, 400, "duplicado");
  // Elegir cuál se usa.
  assert.equal((await post(env, "/api/agente/prompt/usar", { id: "redactor", version: "no-existe" })).status, 400);
  assert.equal((await post(env, "/api/agente/prompt/usar", { id: "redactor", version: r.version })).status, 200);
  a = await red();
  assert.equal(a.promptActivo, r.version);
  assert.equal(JSON.parse(kv.get("prompts:redactor")).activo, r.version);
  // El que está en uso no se borra; el original nunca.
  assert.equal((await post(env, "/api/agente/prompt/borrar", { id: "redactor", version: r.version })).status, 400);
  assert.equal((await post(env, "/api/agente/prompt/borrar", { id: "redactor", version: "original" })).status, 400);
  assert.equal((await post(env, "/api/agente/prompt/usar", { id: "redactor", version: "original" })).status, 200);
  assert.equal((await post(env, "/api/agente/prompt/borrar", { id: "redactor", version: r.version })).status, 200);
  a = await red();
  assert.equal(a.versiones.length, 0);
  assert.equal(kv.has("prompts:redactor"), false);
});

test("Log: cada cambio del panel queda registrado con su resultado y sin claves", async () => {
  const { env } = kvFalso();
  await post(env, "/api/agente/pausa", { id: "publicidad", pausar: true });
  await post(env, "/api/agente/pausa", { id: "no-existe", pausar: true });
  await post(env, "/api/conector/clave", { id: "meta", clave: "EAAB-secreto-de-prueba" });
  await post(env, "/api/web/visita", { pagina: "/" });
  const log = await leerLog(env);
  const pausa = log.filter((r) => r.accion.startsWith("Pausa o reanudación de un agente"));
  assert.equal(pausa.length, 2);
  assert.ok(pausa.some((r) => r.estado === 200 && JSON.parse(r.detalle).peticion.id === "publicidad"));
  assert.ok(pausa.some((r) => r.estado === 400 && /no se aplicó/.test(r.accion) && JSON.parse(r.detalle).error));
  assert.ok(!JSON.stringify(log).includes("EAAB-secreto-de-prueba"), "la clave nunca llega al log");
  assert.ok(!log.some((r) => JSON.stringify(r).includes("/api/web/visita")), "las visitas no se registran");
  assert.ok(log.every((r) => r.tipo === "cambio" && r.origen === "panel"));
});

test("Log: los errores también quedan en el log y se puede filtrar por tipo", async () => {
  const { env } = kvFalso();
  await registrarError(env, { origen: "publicador", mensaje: "Meta respondió 400", detalle: "token=abc123" });
  await registrarLog(env, { tipo: "publicacion", origen: "publicador", accion: "Publicado «X»" });
  const errores = await leerLog(env, "error");
  assert.equal(errores.length, 1);
  assert.equal(errores[0].accion, "Meta respondió 400");
  assert.equal((await leerLog(env, "publicacion")).length, 1);
  assert.equal((await leerLog(env)).length, 2);
});

test("Log: cada ronda programada queda registrada como sistema", async () => {
  const { env } = kvFalso();
  await worker.scheduled({ cron: "*/30 * * * *" }, env, null);
  const sis = await leerLog(env, "sistema");
  assert.equal(sis.length, 1);
  assert.match(sis[0].accion, /cada 30 minutos/);
});

test("Log: oculta campos secretos y guarda solo los últimos registros", async () => {
  assert.deepEqual(ocultarCampos({ id: "meta", clave: "x", datos: { token: "y", nombre: "z" }, vacio: { password: "" } }),
    { id: "meta", clave: "[oculto]", datos: { token: "[oculto]", nombre: "z" }, vacio: { password: "" } });
  for (let i = 0; i < MAX_LOG + 5; i++) await registrarLog({}, { tipo: "sistema", accion: "r" + i });
  const todos = await listarLog({}, { limite: 2000 });
  assert.equal(todos[0].accion, "r" + (MAX_LOG + 4), "el más nuevo primero");
  assert.equal((await listarLog({}, { limite: 1 })).length, 1);
});
