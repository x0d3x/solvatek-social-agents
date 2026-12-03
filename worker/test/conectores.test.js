import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

// KV de mentira con la misma interfaz que CONTROL.
function kvFalso(inicial = {}) {
  const m = new Map(Object.entries(inicial));
  return { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => void m.set(k, v), delete: async (k) => void m.delete(k), m };
}

async function conectores(env) {
  const r = await worker.fetch(new Request("http://local/api/estado"), env);
  const d = await r.json();
  return Object.fromEntries(d.conectores.map((c) => [c.id, c]));
}

test("Gmail y Meta Ads no se muestran conectados sin una prueba real", async () => {
  const c = await conectores({ CONTROL: kvFalso() });
  assert.equal(c.gmail.estado, "por_conectar");
  assert.equal(c["meta-ads"].estado, "sin_verificar");
  assert.equal(c.instagram.estado, "pendiente_secreto");
});

test("Gemini: el texto dice qué clave se usa y no trae el 429 escrito a mano", async () => {
  const c = await conectores({ CONTROL: kvFalso(), GEMINI_API_KEY: "secreto-de-prueba" });
  assert.equal(c.gemini.estado, "clave_guardada");
  assert.match(c.gemini.via, /secreto del Worker/);
  assert.match(c.gemini.via, /aún sin probar/);
  assert.doesNotMatch(c.gemini.via, /429|Carlos/);
});

test("Gemini: la clave del panel manda y una prueba fallida marca error", async () => {
  const kv = kvFalso({
    "clave:gemini": "clave-del-panel",
    "prueba:gemini-imagen": JSON.stringify({ ok: false, detalle: "HTTP 429", fecha: "2026-12-03T21:00:00Z" }),
  });
  const c = await conectores({ CONTROL: kv, GEMINI_API_KEY: "secreto-de-prueba" });
  assert.match(c.gemini.via, /pegada en el panel/);
  assert.match(c.gemini.via, /HTTP 429/);
  assert.equal(c.gemini.estado, "con_error");
});

test("Cambiar la clave de Gemini borra las pruebas anteriores", async () => {
  const kv = kvFalso({ "prueba:gemini-imagen": JSON.stringify({ ok: false, detalle: "HTTP 429", fecha: "2026-12-03T21:00:00Z" }) });
  const env = { CONTROL: kv, GEMINI_API_KEY: "secreto-de-prueba" };
  const r = await worker.fetch(new Request("http://local/api/conector/clave", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "gemini", clave: "clave-nueva-123" }) }), env);
  assert.equal(r.status, 200);
  assert.equal(kv.m.has("prueba:gemini-imagen"), false);
  const c = await conectores(env);
  assert.equal(c.gemini.estado, "clave_guardada");
});

test("la tarjeta muestra en qué termina cada clave, sin revelarla", async () => {
  const kv = kvFalso({ "clave:gemini": "AQ.clave-del-panel-4v9Q" });
  const c = await conectores({ CONTROL: kv, GEMINI_API_KEY: "secreto-antiguo-R5kw" });
  assert.equal(c.gemini.finClave, "…4v9Q");
  assert.match(c.gemini.via, /pegada en el panel \(…4v9Q\)/);
  assert.match(c.gemini.via, /secreto del Worker \(…R5kw\)/);
  assert.doesNotMatch(JSON.stringify(c), /clave-del-panel|secreto-antiguo/);
});

test("guardar una API con espacios internos se rechaza y no borra las pruebas", async () => {
  const kv = kvFalso({ "prueba:gemini": JSON.stringify({ ok: true, detalle: "ok", fecha: "2026-12-03T21:00:00Z" }) });
  const r = await worker.fetch(new Request("http://local/api/conector/clave", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "gemini", clave: "AQ.abc def123" }) }), { CONTROL: kv });
  assert.equal(r.status, 400);
  assert.equal(kv.m.has("clave:gemini"), false);
  assert.equal(kv.m.has("prueba:gemini"), true);
});
