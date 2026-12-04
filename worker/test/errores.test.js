import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker, { esImagenGenerada } from "../src/index.js";
import { tacharSecretos, registrarError, listarErrores, _vaciarErrores } from "../src/errores.js";
import { AGENTES, estadoInicial } from "../src/cola.js";
import { almacenMemoria, _vaciarMemoria } from "../src/almacen.js";

beforeEach(() => { _vaciarErrores(); _vaciarMemoria(); });

async function api(ruta, cuerpo) {
  const init = cuerpo === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) };
  const r = await worker.fetch(new Request("http://local" + ruta, init), {});
  return { status: r.status, datos: await r.json() };
}

test("los errores nunca guardan claves ni tokens", () => {
  const t = tacharSecretos("GET https://graph.facebook.com/me?access_token=EAAB123secreto456&x=1 Bearer abc.def AIzaSyA1234567890abcdef ticket=ABCD-1234");
  assert.doesNotMatch(t, /EAAB123|abc\.def|AIzaSy|ABCD-1234/);
  assert.match(t, /access_token=\[oculto\]/);
});

test("el registro guarda lo más nuevo primero y la API lo lista y lo borra", async () => {
  await registrarError({}, { origen: "cron", mensaje: "primero" });
  await registrarError({}, { origen: "otro-raro", mensaje: "segundo" });
  const lista = await listarErrores({});
  assert.equal(lista[0].mensaje, "segundo");
  assert.equal(lista[0].origen, "servidor"); // origen desconocido se normaliza
  assert.equal((await api("/api/errores")).datos.length, 2);
  assert.equal((await api("/api/errores", { mensaje: "falló un botón", detalle: "stack", ruta: "panel" })).status, 200);
  assert.equal((await api("/api/errores", { nada: 1 })).status, 400);
  const { datos } = await api("/api/errores");
  assert.equal(datos[0].origen, "panel");
  await api("/api/errores/borrar", {});
  assert.equal((await api("/api/errores")).datos.length, 0);
});

test("una excepción en una ruta queda registrada y responde 500", async () => {
  const r = await worker.fetch(new Request("http://local/api/aprobar", { method: "POST", headers: { "content-type": "application/json" }, body: "{no es json" }), {});
  await api("/api/pausa", { pausar: false }); // por si quedó en pausa por otro test
  const r2 = await worker.fetch(new Request("http://local/api/rechazar", { method: "POST", headers: { "content-type": "application/json" }, body: "{no es json" }), {});
  assert.ok([r.status, r2.status].includes(500));
  const { datos } = await api("/api/errores");
  assert.ok(datos.some((e) => e.origen === "servidor" && /\/api\/(aprobar|rechazar)/.test(e.ruta)));
});

test("al publicar un post se borran sus imágenes generadas, no las plantillas", async () => {
  assert.equal(esImagenGenerada("assets/post-web.png"), false);
  assert.equal(esImagenGenerada("generadas/abc.png"), true);
  await api("/api/reiniciar", {});
  await api("/api/pausa", { pausar: false });
  const trabajos = (await api("/api/trabajos")).datos;
  const tema = trabajos.find((t) => t.tipo === "publicacion").tema;
  // La pieza de este tema simula una imagen generada.
  const pieza = trabajos.find((t) => t.tema === tema && t.tipo === "pieza_imagen");
  await almacenMemoria.guardarTrabajos([{ ...pieza, imagen: "generadas/" + pieza.id + ".png" }], { reemplazar: true });
  const otra = trabajos.find((t) => t.tema !== tema && t.tipo === "pieza_imagen");
  for (const t of (await api("/api/aprobaciones")).datos.filter((x) => x.tema === tema)) await api("/api/aprobar", { id: t.id });
  const post = (await api("/api/aprobaciones")).datos.find((x) => x.tema === tema && x.tipo === "publicacion");
  assert.ok(post, "el post queda listo para decidir");
  assert.equal((await api("/api/aprobar", { id: post.id })).status, 200);
  const despues = (await api("/api/trabajos")).datos;
  assert.equal(despues.find((t) => t.id === pieza.id).imagen, undefined);
  assert.equal(despues.find((t) => t.id === otra.id).imagen, otra.imagen);
});

test("cada agente declara sus APIs y todas existen en Conectores; Ideogram ya no está", () => {
  const ids = new Set(estadoInicial("2026-12-07").conectores.map((c) => c.id));
  assert.equal(ids.has("ideogram"), false);
  assert.equal(ids.has("mercado-publico"), false);
  for (const a of AGENTES) {
    assert.ok(Array.isArray(a.apis), a.id);
    for (const x of a.apis) assert.ok(ids.has(x.id) && x.uso, `${a.id} → ${x.id}`);
  }
  assert.deepEqual(AGENTES.find((a) => a.id === "publicidad").apis.map((x) => x.id), ["meta-ads", "gemini"]);
});

test("la verificación guarda el estado de cada API para el detalle del agente", async () => {
  const kv = new Map([["clave:google-maps", "clave-de-prueba-maps-1234"]]);
  const CONTROL = { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) };
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { status: "PERMISSION_DENIED" } }), { status: 403 });
  try {
    const env = { CONTROL };
    const v = await (await worker.fetch(new Request("http://local/api/verificar", { method: "POST", body: "{}" }), env)).json();
    assert.equal(v.resultados.find((r) => r.id === "google-maps").ok, false);
    const estado = await (await worker.fetch(new Request("http://local/api/estado"), env)).json();
    const c = estado.conectores.find((x) => x.id === "google-maps");
    assert.equal(c.verificacion.ok, false);
    assert.ok(c.verificacion.fecha);
    const errs = await listarErrores({});
    assert.ok(errs.some((e) => e.origen === "verificacion" && !/clave-de-prueba/.test(e.detalle)));
  } finally {
    globalThis.fetch = original;
  }
});
