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

test("Gemini ya no aparece como conector", async () => {
  const c = await conectores({ CONTROL: kvFalso(), GEMINI_API_KEY: "secreto-de-prueba" });
  assert.equal(c.gemini, undefined);
});

test("generar imagen con Gemini ya no existe y la verificación no prueba Gemini", async () => {
  const env = { CONTROL: kvFalso(), GEMINI_API_KEY: "secreto-de-prueba" };
  const r = await worker.fetch(new Request("http://local/api/generar-imagen", { method: "POST", body: "{}" }), env);
  assert.equal(r.status, 404);
  const v = await (await worker.fetch(new Request("http://local/api/verificar", { method: "POST", body: "{}" }), env)).json();
  assert.equal(v.resultados.some((x) => /gemini/i.test(x.id + x.nombre)), false);
});

test("la tarjeta muestra en qué termina la clave guardada, sin revelarla", async () => {
  const kv = kvFalso({ "clave:meta-ads": "token-de-anuncios-9xQz" });
  const c = await conectores({ CONTROL: kv });
  assert.equal(c["meta-ads"].finClave, "…9xQz");
  assert.equal(c["meta-ads"].estado, "clave_guardada");
  assert.doesNotMatch(JSON.stringify(c), /token-de-anuncios/);
});

test("guardar una API con espacios internos se rechaza", async () => {
  const kv = kvFalso();
  const r = await worker.fetch(new Request("http://local/api/conector/clave", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "meta-ads", clave: "abc def123456" }) }), { CONTROL: kv });
  assert.equal(r.status, 400);
  assert.equal(kv.m.has("clave:meta-ads"), false);
});

test("al Diseñador se le pueden dejar instrucciones; a otros agentes no", async () => {
  const kv = kvFalso();
  const post = (cuerpo) => worker.fetch(new Request("http://local/api/agente/instrucciones", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }), { CONTROL: kv });
  assert.equal((await post({ id: "disenador", texto: "  Fondos más oscuros y menos texto  " })).status, 200);
  assert.equal(kv.m.get("instrucciones:disenador"), "Fondos más oscuros y menos texto");
  const d = await (await worker.fetch(new Request("http://local/api/estado"), { CONTROL: kv })).json();
  assert.equal(d.agentes.find((a) => a.id === "disenador").instrucciones, "Fondos más oscuros y menos texto");
  assert.equal((await post({ id: "redactor", texto: "hola" })).status, 400);
  assert.equal((await post({ id: "disenador", texto: "x".repeat(1501) })).status, 400);
  await post({ id: "disenador", texto: "" });
  assert.equal(kv.m.has("instrucciones:disenador"), false);
});
