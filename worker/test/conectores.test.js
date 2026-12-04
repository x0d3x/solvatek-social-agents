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
  assert.equal(c.instagram.estado, "por_conectar");
});

test("un secreto del Worker ya no conecta Meta: el token se pega en el panel", async () => {
  const c = await conectores({ CONTROL: kvFalso(), META_PAGE_TOKEN: "secreto-viejo" });
  assert.equal(c.instagram.estado, "por_conectar");
  assert.equal(c.facebook.estado, "por_conectar");
  const conPanel = await conectores({ CONTROL: kvFalso({ "clave:instagram": "token-de-pagina-abcd" }) });
  assert.equal(conPanel.instagram.estado, "clave_guardada");
});

test("Gemini es un conector que se pega en el panel; un secreto del Worker no lo conecta", async () => {
  const c = await conectores({ CONTROL: kvFalso(), GEMINI_API_KEY: "secreto-de-prueba" });
  assert.equal(c.gemini.estado, "por_conectar");
  const conPanel = await conectores({ CONTROL: kvFalso({ "clave:gemini": "AIza-clave-de-prueba-1234" }) });
  assert.equal(conPanel.gemini.estado, "clave_guardada");
  assert.equal(conPanel.gemini.finClave, "…1234");
});

test("sin API pegada en el panel, la verificación no prueba Gemini", async () => {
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

test("a cualquier agente se le pueden dejar instrucciones; a uno que no existe, no", async () => {
  const kv = kvFalso();
  const post = (cuerpo) => worker.fetch(new Request("http://local/api/agente/instrucciones", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }), { CONTROL: kv });
  assert.equal((await post({ id: "disenador", texto: "  Fondos más oscuros y menos texto  " })).status, 200);
  assert.equal(kv.m.get("instrucciones:disenador"), "Fondos más oscuros y menos texto");
  const d = await (await worker.fetch(new Request("http://local/api/estado"), { CONTROL: kv })).json();
  assert.equal(d.agentes.find((a) => a.id === "disenador").instrucciones, "Fondos más oscuros y menos texto");
  assert.equal((await post({ id: "redactor", texto: "hola" })).status, 200);
  assert.equal((await post({ id: "no-existe", texto: "hola" })).status, 400);
  assert.equal((await post({ id: "disenador", texto: "x".repeat(1501) })).status, 400);
  await post({ id: "disenador", texto: "" });
  assert.equal(kv.m.has("instrucciones:disenador"), false);
});

test("Google Maps aparece como conector y Verificar APIs la prueba de verdad", async () => {
  const kv = kvFalso({ "clave:google-maps": "clave-maps-de-prueba-AbCd" });
  const c = await conectores({ CONTROL: kv });
  assert.equal(c["google-maps"].estado, "clave_guardada");
  assert.equal(c["google-maps"].finClave, "…AbCd");
  const original = globalThis.fetch;
  const llamadas = [];
  globalThis.fetch = async (url, init) => {
    llamadas.push({ url: String(url), init });
    if (String(url).includes("places.googleapis.com")) return new Response(JSON.stringify({ places: [{ id: "x" }] }), { status: 200 });
    return new Response("{}", { status: 400 });
  };
  try {
    const v = await (await worker.fetch(new Request("http://local/api/verificar", { method: "POST", body: "{}" }), { CONTROL: kv })).json();
    const maps = v.resultados.find((r) => r.id === "google-maps");
    assert.equal(maps.ok, true);
    const llamada = llamadas.find((l) => l.url.includes("places:searchText"));
    assert.equal(llamada.init.headers["X-Goog-Api-Key"], "clave-maps-de-prueba-AbCd");
    assert.equal(llamada.init.headers["X-Goog-FieldMask"], "places.id");
    assert.doesNotMatch(JSON.stringify(v), /clave-maps-de-prueba/);
  } finally {
    globalThis.fetch = original;
  }
});

test("Verificar APIs prueba Gemini de verdad, con la clave en la cabecera", async () => {
  const original = globalThis.fetch;
  const llamadas = [];
  globalThis.fetch = async (url, init) => {
    llamadas.push({ url: String(url), init });
    return new Response(JSON.stringify({ models: [{ name: "models/gemini-2.5-flash" }, { name: "models/gemini-2.5-flash-image" }] }), { status: 200 });
  };
  try {
    const env = { CONTROL: kvFalso({ "clave:gemini": "AIza-clave-de-prueba-9876" }) };
    const v = await (await worker.fetch(new Request("http://local/api/verificar", { method: "POST", body: "{}" }), env)).json();
    const g = v.resultados.find((r) => r.id === "gemini");
    assert.equal(g.ok, true);
    assert.match(g.detalle, /…9876/);
    const llamada = llamadas.find((l) => l.url.includes("generativelanguage"));
    assert.equal(llamada.url.includes("AIza"), false);
    assert.equal(llamada.init.headers["x-goog-api-key"], "AIza-clave-de-prueba-9876");
  } finally {
    globalThis.fetch = original;
  }
});
