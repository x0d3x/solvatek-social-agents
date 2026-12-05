import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker, { ejecutarPublicacion } from "../src/index.js";
import { crearPlanSemanal, avanzarCola, trabajoDetenido, PREFIJO_ANUNCIO } from "../src/cola.js";
import { _vaciarMemoria } from "../src/almacen.js";
import { _vaciarErrores } from "../src/errores.js";

beforeEach(() => { _vaciarMemoria(); _vaciarErrores(); });

function aplicar(trabajos, cambios) {
  for (const c of cambios) {
    const i = trabajos.findIndex((t) => t.id === c.id);
    const { desde, ...resto } = c;
    trabajos[i] = resto;
  }
  return trabajos;
}
const delAnuncio = (ts) => ts.filter((t) => t.tema.startsWith(PREFIJO_ANUNCIO));

test("con Publicidad en pausa, la cadena del anuncio no avanza y los posts siguen", () => {
  const ts = crearPlanSemanal("2026-12-07");
  const antesAd = JSON.stringify(delAnuncio(ts));
  aplicar(ts, avanzarCola(ts, [], { generadorImagen: true, pausados: ["publicidad"] }));
  assert.equal(JSON.stringify(delAnuncio(ts)), antesAd, "nada del anuncio cambia");
  assert.ok(ts.some((t) => !t.tema.startsWith(PREFIJO_ANUNCIO) && t.estado === "aprobado"), "los posts avanzan solos");
  // Al reanudar, el encargo sale y el Diseñador toma la pieza.
  aplicar(ts, avanzarCola(ts, [], { generadorImagen: true }));
  assert.equal(delAnuncio(ts).find((t) => t.tipo === "encargo_anuncio").estado, "aprobado");
  assert.equal(delAnuncio(ts).find((t) => t.tipo === "pieza_anuncio").estado, "trabajando");
});

test("pausar un agente detiene solo sus trabajos", () => {
  assert.equal(trabajoDetenido({ agente: "redactor", tema: "X" }, ["redactor"]), true);
  assert.equal(trabajoDetenido({ agente: "seo", tema: "X" }, ["redactor"]), false);
  assert.equal(trabajoDetenido({ agente: "disenador", tema: PREFIJO_ANUNCIO + "X" }, ["publicidad"]), true);
  assert.equal(trabajoDetenido({ agente: "disenador", tema: "X" }, ["publicidad"]), false);
});

test("API: pausar y reanudar Publicidad se guarda en KV y se ve en el estado", async () => {
  const kv = new Map();
  const env = { CONTROL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } };
  const post = (cuerpo) => worker.fetch(new Request("http://local/api/agente/pausa", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }), env);
  assert.equal((await post({ id: "no-existe", pausar: true })).status, 400);
  assert.equal((await post({ id: "publicidad", pausar: true })).status, 200);
  assert.deepEqual(JSON.parse(kv.get("agentes_pausados")), ["publicidad"]);
  let e = await (await worker.fetch(new Request("http://local/api/estado"), env)).json();
  const pub = e.agentes.find((a) => a.id === "publicidad");
  assert.equal(pub.estado, "pausado");
  assert.match(pub.vuelve.texto, /no encarga anuncios/);
  // En pausa, nada de la cadena del anuncio cambia entre visitas.
  const ad = (x) => JSON.stringify(x.trabajos.filter((t) => t.tema.startsWith(PREFIJO_ANUNCIO)).map((t) => t.estado));
  const antes = ad(e);
  for (let i = 0; i < 3; i++) e = await (await worker.fetch(new Request("http://local/api/estado"), env)).json();
  assert.equal(ad(e), antes);
  assert.equal((await post({ id: "publicidad", pausar: false })).status, 200);
  e = await (await worker.fetch(new Request("http://local/api/estado"), env)).json();
  assert.notEqual(e.agentes.find((a) => a.id === "publicidad").estado, "pausado");
  assert.equal(JSON.parse(kv.get("agentes_pausados")).length, 0);
});

test("con el Publicador en pausa no se publica nada", async () => {
  const kv = new Map([["agentes_pausados", JSON.stringify(["publicador"])], ["clave:instagram", "EAA-token-de-prueba"]]);
  const env = { CONTROL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } };
  await worker.fetch(new Request("http://local/api/estado"), env);
  let llamadas = 0;
  const r = await ejecutarPublicacion(env, { fetchFn: async () => { llamadas++; return new Response("{}"); } });
  assert.equal(r.omitido, "Publicador en pausa");
  assert.equal(llamadas, 0);
});

test("cada agente dice con qué otros agentes trabaja, y todos existen", async () => {
  const { AGENTES } = await import("../src/cola.js");
  const ids = new Set(AGENTES.map((a) => a.id));
  for (const a of AGENTES) {
    assert.ok(a.deshabilitado || a.trabajaCon.length >= 1, a.id);
    for (const x of a.trabajaCon) assert.ok(ids.has(x.id) && x.id !== a.id && x.para, `${a.id} → ${x.id}`);
  }
  assert.deepEqual(AGENTES.find((a) => a.id === "publicidad").trabajaCon.map((x) => x.id), ["disenador", "redactor", "guardian", "analista-ads"]);
});

test("con Publicidad en pausa, el Diseñador, el Redactor y el Guardián siguen con los posts y avisan qué espera", async () => {
  const kv = new Map([["agentes_pausados", JSON.stringify(["publicidad"])]]);
  const env = { CONTROL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } };
  const e = await (await worker.fetch(new Request("http://local/api/estado"), env)).json();
  for (const id of ["disenador", "redactor", "guardian"]) {
    const a = e.agentes.find((x) => x.id === id);
    assert.notEqual(a.estado, "pausado", id);
    assert.match(a.enEspera, /Sigue trabajando en los posts/, id);
  }
  assert.ok(e.trabajos.some((t) => t.agente === "redactor" && t.tipo === "copy" && t.estado === "aprobado"), "los copys de los posts avanzan");
  const p = await (await worker.fetch(new Request("http://local/api/agentes/prompts"), env)).json();
  const dis = p.agentes.find((a) => a.id === "disenador");
  assert.match(dis.promptBase, /Eres Diseñador/);
  assert.ok(dis.promptReal);
  assert.equal(p.agentes.find((a) => a.id === "publicidad").pausado, true);
  assert.equal(p.agentes.length, 22);
});

test("instrucciones de Publicidad se suman al prompt del anuncio", async () => {
  const kv = new Map();
  const env = { CONTROL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } };
  const r = await worker.fetch(new Request("http://local/api/agente/instrucciones", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "publicidad", texto: "foco en pymes de Concón" }) }), env);
  assert.equal(r.status, 200);
  const p = await (await worker.fetch(new Request("http://local/api/agentes/prompts"), env)).json();
  assert.match(p.agentes.find((a) => a.id === "publicidad").promptReal, /foco en pymes de Concón/);
});
