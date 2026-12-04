import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker, { elegirModeloImagen } from "../src/index.js";
import { _vaciarMemoria, almacenMemoria } from "../src/almacen.js";
import { listarErrores, _vaciarErrores } from "../src/errores.js";

beforeEach(() => { _vaciarMemoria(); _vaciarErrores(); });

function kvFalso(inicial = {}) {
  const m = new Map(Object.entries(inicial));
  return { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => void m.set(k, v), delete: async (k) => void m.delete(k), m };
}
async function api(ruta, cuerpo, env = {}) {
  const init = cuerpo === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) };
  const r = await worker.fetch(new Request("http://local" + ruta, init), env);
  return { status: r.status, datos: await r.json() };
}
async function conFetchFalso(responder, fn) {
  const original = globalThis.fetch;
  const llamadas = [];
  globalThis.fetch = async (url, init = {}) => { llamadas.push({ url: String(url), init }); return responder(String(url), init); };
  try { return await fn(llamadas); } finally { globalThis.fetch = original; }
}
const respuesta = (d, status = 200) => new Response(JSON.stringify(d), { status });

test("elige un modelo de imagen de la cuenta, primero los flash-image", async () => {
  await conFetchFalso(() => respuesta({ models: [
    { name: "models/gemini-3-pro-image", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-2.5-flash-image", supportedGenerationMethods: ["generateContent"] },
    { name: "models/imagen-4.0-generate", supportedGenerationMethods: ["predict"] },
  ] }), async () => {
    assert.equal(await elegirModeloImagen("clave"), "gemini-2.5-flash-image");
  });
  await conFetchFalso(() => respuesta({ error: { message: "x" } }, 500), async () => {
    assert.equal(await elegirModeloImagen("clave"), "gemini-2.5-flash-image"); // respaldo
  });
});

test("probar imagen: pide la API, genera con la clave en la cabecera y limita a una por minuto", async () => {
  assert.equal((await api("/api/gemini/probar-imagen", {}, { CONTROL: kvFalso() })).status, 400);
  const env = { CONTROL: kvFalso({ "clave:gemini": "AIza-clave-prueba-5555" }) };
  await conFetchFalso((url) => url.includes(":generateContent")
    ? respuesta({ candidates: [{ content: { parts: [{ text: "ok" }, { inlineData: { mimeType: "image/png", data: "iVBORw0KGgo=" } }] } }] })
    : respuesta({ models: [{ name: "models/gemini-2.5-flash-image", supportedGenerationMethods: ["generateContent"] }] }),
  async (llamadas) => {
    const r = await api("/api/gemini/probar-imagen", { prompt: "una pieza de prueba" }, env);
    assert.equal(r.status, 200);
    assert.equal(r.datos.imagen, "iVBORw0KGgo=");
    assert.equal(r.datos.modelo, "gemini-2.5-flash-image");
    const gen = llamadas.find((l) => l.url.includes(":generateContent"));
    assert.equal(gen.url.includes("AIza"), false);
    assert.equal(gen.init.headers["x-goog-api-key"], "AIza-clave-prueba-5555");
    const cuerpo = JSON.parse(gen.init.body);
    assert.equal(cuerpo.contents[0].parts[0].text, "una pieza de prueba");
    assert.equal(cuerpo.generationConfig.imageConfig.aspectRatio, "4:5");
    assert.equal((await api("/api/gemini/probar-imagen", {}, env)).status, 429);
  });
});

test("si Gemini falla, el panel recibe el motivo y queda en Errores sin la clave", async () => {
  const env = { CONTROL: kvFalso({ "clave:gemini": "AIza-clave-prueba-7777" }) };
  await conFetchFalso((url) => url.includes(":generateContent")
    ? respuesta({ error: { message: "API key not valid" } }, 400)
    : respuesta({ models: [] }),
  async () => {
    const r = await api("/api/gemini/probar-imagen", {}, env);
    assert.equal(r.status, 502);
    assert.match(r.datos.error, /API key not valid/);
  });
  const errs = await listarErrores({});
  assert.ok(errs.some((e) => e.origen === "gemini" && !/AIza-clave/.test(e.detalle)));
});

test("limpiar a un agente rehace su trabajo, devuelve el post a aprobación y no toca lo publicado", async () => {
  await api("/api/reiniciar", {});
  await api("/api/pausa", { pausar: false });
  // Las piezas sin imagen propia se dan por generadas (no hay generador en la prueba).
  const sinImagen = (await api("/api/trabajos")).datos.filter((t) => t.tipo === "pieza_imagen" && !t.imagen);
  await almacenMemoria.guardarTrabajos(sinImagen.map((t) => ({ ...t, estado: "trabajando", imagen: "media/" + t.id, motivoRechazo: undefined })), { reemplazar: true });
  const pend = (await api("/api/aprobaciones")).datos;
  const temaA = pend.find((x) => x.tipo === "pieza_imagen").tema;
  // Tema A: apruebo sus 4 piezas y publico el post.
  for (const t of pend.filter((x) => x.tema === temaA)) await api("/api/aprobar", { id: t.id });
  const postA = (await api("/api/aprobaciones")).datos.find((x) => x.tema === temaA && x.tipo === "publicacion");
  await api("/api/aprobar", { id: postA.id });
  // Sin token de Meta queda aprobado; se simula que el Publicador ya lo publicó.
  const aprobadoA = (await api("/api/trabajos")).datos.find((t) => t.id === postA.id);
  assert.equal(aprobadoA.estado, "aprobado");
  await almacenMemoria.guardarPublicacion({ ...aprobadoA, estado: "publicado", publicacionId: "m1" }, "aprobado");
  // Tema B: rechazo el copy del Redactor.
  const copyB = pend.find((x) => x.tema !== temaA && x.tipo === "copy");
  await api("/api/rechazar", { id: copyB.id, motivo: "muy largo" });

  const r = await api("/api/agente/reiniciar", { id: "redactor" });
  assert.equal(r.status, 200);
  assert.equal(r.datos.reiniciados, 3); // el copy del post ya publicado no se rehace; los otros 2 y el del anuncio sí
  assert.equal(r.datos.conservados, 1);
  const trabajos = (await api("/api/trabajos")).datos;
  const copyBahora = trabajos.find((t) => t.id === copyB.id);
  assert.equal(copyBahora.estado, "esperando_aprobacion");
  assert.equal(copyBahora.motivoRechazo, undefined);
  assert.equal(trabajos.find((t) => t.id === postA.id).estado, "publicado");

  const p = await api("/api/agente/reiniciar", { id: "publicador" });
  assert.equal(p.datos.conservados, 1); // el post publicado no se toca
  assert.equal((await api("/api/agente/reiniciar", { id: "tendencias" })).status, 400);
  assert.equal((await api("/api/agente/reiniciar", { id: "no-existe" })).status, 404);
});
