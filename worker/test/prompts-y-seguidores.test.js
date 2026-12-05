import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { _vaciarMemoria } from "../src/almacen.js";
import { _vaciarErrores } from "../src/errores.js";
import { _vaciarLog } from "../src/log.js";
import { leerCuentas, agregarSeguidores, seguidosRecientes } from "../src/seguidores.js";
import { procesarComentarios } from "../src/interaccion.js";

beforeEach(() => { _vaciarMemoria(); _vaciarErrores(); _vaciarLog(); });

const kvFalso = () => {
  const kv = new Map();
  return { kv, env: { CONTROL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } } };
};
const post = (env, ruta, cuerpo) => worker.fetch(new Request("http://local" + ruta, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }), env);
const get = async (env, ruta) => (await worker.fetch(new Request("http://local" + ruta), env)).json();

test("prompts: un guardado se edita en su lugar y se puede usar apenas se crea", async () => {
  const { kv, env } = kvFalso();
  const red = async () => (await get(env, "/api/agentes/prompts")).agentes.find((a) => a.id === "redactor");
  const r = await (await post(env, "/api/agente/prompt", { id: "redactor", texto: "Corto y cercano.", nombre: "Cercano", usar: true })).json();
  assert.equal((await red()).promptActivo, r.version, "con usar:true queda en uso");

  const ed = await post(env, "/api/agente/prompt/editar", { id: "redactor", version: r.version, texto: "Corto, cercano y sin tecnicismos.", nombre: "Cercano 2" });
  assert.equal(ed.status, 200);
  const v = (await red()).versiones[0];
  assert.equal(v.texto, "Corto, cercano y sin tecnicismos.");
  assert.equal(v.nombre, "Cercano 2");
  assert.ok(v.editado);
  assert.equal(JSON.parse(kv.get("prompts:redactor")).activo, r.version, "editar no cambia cuál está en uso");

  assert.equal((await post(env, "/api/agente/prompt/editar", { id: "redactor", version: "original", texto: "x" })).status, 400, "el original no se edita");
  assert.equal((await post(env, "/api/agente/prompt/editar", { id: "redactor", version: r.version, texto: "" })).status, 400);
  assert.equal((await post(env, "/api/agente/prompt/editar", { id: "redactor", version: "no-existe", texto: "x" })).status, 400);
  const otro = await (await post(env, "/api/agente/prompt", { id: "redactor", texto: "Otro texto." })).json();
  assert.equal((await red()).promptActivo, r.version, "sin usar:true no se activa");
  assert.equal((await post(env, "/api/agente/prompt/editar", { id: "redactor", version: otro.version, texto: "Corto, cercano y sin tecnicismos." })).status, 400, "no deja dos iguales");
});

test("prospectos: lee cuentas pegadas de líneas, @, links y descarta nombres y botones", () => {
  const { cuentas, ignoradas } = leerCuentas([
    "@agencia.web", "Agencia Web Chile", "Seguir", "dev_pyme", "https://www.instagram.com/tienda.cl/",
    "https://www.facebook.com/negocio.local", "https://www.facebook.com/profile.php?id=1000123", "12345", "dev_pyme",
  ].join("\n"));
  assert.deepEqual(cuentas, [
    { red: "instagram", usuario: "agencia.web" },
    { red: "instagram", usuario: "dev_pyme" },
    { red: "instagram", usuario: "tienda.cl" },
    { red: "facebook", usuario: "negocio.local" },
    { red: "facebook", usuario: "1000123" },
  ]);
  assert.deepEqual(ignoradas, ["Agencia Web Chile", "Seguir", "12345"]);
  const r = agregarSeguidores([{ red: "instagram", usuario: "dev_pyme", estado: "seguido" }], cuentas, { origen: "@competidor" });
  assert.equal(r.agregadas, 4);
  assert.equal(r.repetidas, 1);
  assert.equal(r.lista[1].origen, "competidor");
  assert.equal(r.lista[1].estado, "pendiente");
});

test("prospectos API: agrega, marca seguidas con aviso de tope y borra", async () => {
  const { kv, env } = kvFalso();
  const { config } = await get(env, "/api/config");
  const guardada = await (await post(env, "/api/config", { config: { ...config, interaccion: { ...config.interaccion, maxSeguirDia: 2, maxSeguirHora: 2, tamanoTanda: 1 } } })).json();
  assert.equal(guardada.ok, true, JSON.stringify(guardada));
  assert.equal((await post(env, "/api/seguidores/agregar", { texto: "Solo nombres con espacios" })).status, 400);
  const a = await (await post(env, "/api/seguidores/agregar", { red: "instagram", origen: "rival", texto: "uno\ndos\ntres\n@uno" })).json();
  assert.equal(a.agregadas, 3);
  let d = await get(env, "/api/seguidores");
  assert.equal(d.lista.length, 3);
  assert.equal(d.topes.dia, 2);
  const m = await (await post(env, "/api/seguidores/estado", { claves: ["instagram:uno", "instagram:dos", "instagram:tres"], estado: "seguido" })).json();
  assert.equal(m.cambiadas, 3);
  assert.equal(m.seguidos.hoy, 3);
  assert.match(m.avisos.join(" "), /tope de 2 al día/);
  assert.equal((await post(env, "/api/seguidores/estado", { claves: ["instagram:uno"], estado: "raro" })).status, 400);
  await post(env, "/api/seguidores/estado", { claves: ["instagram:uno"], estado: "pendiente" });
  d = await get(env, "/api/seguidores");
  assert.equal(d.lista.find((s) => s.usuario === "uno").seguidoEl, undefined);
  assert.equal(seguidosRecientes(d.lista, d.lista.find((s) => s.seguidoDia).seguidoDia).hoy, 2);
  const b = await (await post(env, "/api/seguidores/borrar", { claves: ["instagram:dos"] })).json();
  assert.equal(b.borradas, 1);
  assert.equal(JSON.parse(kv.get("seguidores:competencia")).length, 2);
});

test("las respuestas automáticas respetan el tope de comentarios por día que se le pase", async () => {
  const fetchFn = async (url) => {
    const u = String(url);
    if (u.includes("/comments")) return new Response(JSON.stringify({ data: [1, 2, 3].map((n) => ({ id: "c" + n, text: "genial", username: "cliente" + n })) }));
    return new Response(JSON.stringify({ id: "r" }));
  };
  const { resumen } = await procesarComentarios({ token: "t", fetchFn, mediaIds: ["m1"], fechaHoy: "2026-12-05", tope: 2 });
  assert.equal(resumen.respondidos, 2);
  assert.equal(resumen.topeAlcanzado, true);
});
