import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker, { promptAnuncio } from "../src/index.js";
import { crearPlanSemanal, avanzarCola, revisarAnuncio, temaAnuncio, PREFIJO_ANUNCIO, TEMAS_SEMANALES } from "../src/cola.js";
import { _vaciarMemoria } from "../src/almacen.js";
import { listarErrores, _vaciarErrores } from "../src/errores.js";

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
const de = (ts, tipo) => ts.find((t) => t.tipo === tipo);

test("el plan trae un anuncio semanal: Publicidad encarga, Diseñador crea, Redactor y Guardián revisan", () => {
  const ad = delAnuncio(crearPlanSemanal("2026-12-07"));
  assert.deepEqual(ad.map((t) => `${t.agente}:${t.tipo}`), [
    "publicidad:encargo_anuncio", "disenador:pieza_anuncio", "redactor:copy_anuncio", "guardian:revision_anuncio", "publicidad:campana",
  ]);
  assert.match(de(ad, "encargo_anuncio").detalle, /llamativa/);
  // El servicio del anuncio rota semana a semana.
  const temas = new Set(["2026-12-07", "2026-12-14", "2026-12-21"].map((s) => temaAnuncio(s).tema));
  assert.equal(temas.size, TEMAS_SEMANALES.filter((t) => t.anuncio).length);
});

test("sin Gemini la pieza del anuncio queda bloqueada; con Gemini el Diseñador la toma", () => {
  const ts = crearPlanSemanal("2026-12-07");
  aplicar(ts, avanzarCola(ts, [], { generadorImagen: false }));
  assert.equal(de(delAnuncio(ts), "encargo_anuncio").estado, "aprobado");
  assert.equal(de(delAnuncio(ts), "pieza_anuncio").estado, "bloqueado");
  assert.match(de(delAnuncio(ts), "pieza_anuncio").motivoRechazo, /Gemini/);
  aplicar(ts, avanzarCola(ts, [], { generadorImagen: true }));
  const pieza = de(delAnuncio(ts), "pieza_anuncio");
  assert.equal(pieza.estado, "trabajando");
  assert.equal(pieza.motivoRechazo, undefined);
  assert.equal(de(delAnuncio(ts), "revision_anuncio").estado, "en_cola"); // espera la pieza
});

test("con la pieza lista, el Guardián revisa y la campaña va a aprobación al aprobar todo", () => {
  const ts = crearPlanSemanal("2026-12-07");
  aplicar(ts, avanzarCola(ts, [], { generadorImagen: true }));
  de(delAnuncio(ts), "pieza_anuncio").imagen = "media/x";
  aplicar(ts, avanzarCola(ts, [], { generadorImagen: true }));
  const qa = de(delAnuncio(ts), "revision_anuncio");
  assert.equal(qa.estado, "esperando_aprobacion", qa.detalle);
  assert.match(qa.detalle, /habla del servicio encargado/);
  for (const t of delAnuncio(ts)) if (t.estado === "esperando_aprobacion") t.estado = "aprobado";
  aplicar(ts, avanzarCola(ts, [], { generadorImagen: true }));
  assert.equal(de(delAnuncio(ts), "campana").estado, "esperando_aprobacion");
});

test("revisión del anuncio: largo de Meta, WhatsApp, contexto y promesas falsas", () => {
  const piezas = (titular, texto) => [{ tipo: "pieza_anuncio", detalle: titular, imagen: "x" }, { tipo: "copy_anuncio", detalle: texto }];
  assert.equal(revisarAnuncio(piezas("Tu web nueva", "Web a medida. Escríbenos por WhatsApp."), ["web"]).ok, true);
  const mal = revisarAnuncio(piezas("Un titular demasiado largo que no cabe en el anuncio", "Sistema 100% garantizado. " + "x".repeat(120)), ["web"]);
  assert.equal(mal.ok, false);
  for (const f of ["titular", "texto", "WhatsApp", "servicio encargado", "promesas falsas"]) assert.ok(mal.fallas.some((x) => x.includes(f)), f);
  // Los textos reales del plan pasan la revisión.
  for (const t of TEMAS_SEMANALES.filter((x) => x.anuncio)) assert.equal(revisarAnuncio(piezas(t.anuncio.titular, t.anuncio.texto), t.anuncio.contexto).ok, true, t.tema);
});

test("el Diseñador genera la pieza del anuncio con Gemini, queda servida y pasa a revisión", async () => {
  const kv = new Map([["clave:gemini", "AIza-clave-anuncio-9999"], ["instrucciones:disenador", "usar mucho naranjo"]]);
  const CONTROL = { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) };
  const env = { CONTROL };
  const original = globalThis.fetch;
  const prompts = [];
  globalThis.fetch = async (url, init = {}) => {
    // Las llamadas de texto del Redactor (sin imagen) no cuentan aquí.
    if (String(url).includes(":generateContent") && !/responseModalities/.test(init.body)) return new Response("{}", { status: 503 });
    if (String(url).includes(":generateContent")) {
      prompts.push(JSON.parse(init.body).contents[0].parts[0].text);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "iVBORw0KGgo=" } }] } }] }));
    }
    return new Response(JSON.stringify({ models: [{ name: "models/gemini-2.5-flash-image" }] }));
  };
  try {
    // Una pieza por visita: se visita hasta que no quedan piezas sin imagen.
    let e;
    for (let i = 0; i < 10; i++) e = await (await worker.fetch(new Request("http://local/api/estado"), env)).json();
    const pieza = e.trabajos.find((t) => t.tipo === "pieza_anuncio");
    const generadas = e.trabajos.filter((t) => ["pieza_anuncio", "pieza_imagen", "pieza_historia"].includes(t.tipo) && String(t.imagen || "").startsWith("media/"));
    assert.equal(prompts.length, generadas.length);
    const delAd = prompts.find((p) => /paid Instagram and Facebook ad/.test(p));
    assert.ok(delAd, "el prompt del anuncio usa el formato de anuncio");
    assert.match(delAd, /headline reading/, "el anuncio lleva su titular dentro de la imagen");
    assert.match(delAd, /usar mucho naranjo/);
    // Los posts sin imagen propia llevan el titular dentro de la pieza.
    for (const t of generadas.filter((x) => x.tipo === "pieza_imagen")) assert.ok(prompts.some((p) => p.includes(t.detalle)), t.tema);
    assert.equal(pieza.estado, "esperando_aprobacion");
    assert.equal(pieza.imagen, "media/" + encodeURIComponent(pieza.id));
    const img = await worker.fetch(new Request("http://local/" + pieza.imagen), env);
    assert.equal(img.status, 200);
    assert.equal(img.headers.get("content-type"), "image/png");
    assert.equal(e.trabajos.find((t) => t.tipo === "revision_anuncio").estado, "esperando_aprobacion");
    // No vuelve a generar en la siguiente visita.
    await worker.fetch(new Request("http://local/api/estado"), env);
    assert.equal(prompts.length, generadas.length);
  } finally {
    globalThis.fetch = original;
  }
});

test("si Gemini falla, la pieza sigue en trabajo, queda en Errores y no se reintenta en cada visita", async () => {
  const kv = new Map([["clave:gemini", "AIza-clave-anuncio-8888"]]);
  const env = { CONTROL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } };
  const original = globalThis.fetch;
  let generaciones = 0;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes(":generateContent") && !/responseModalities/.test(init.body)) return new Response("{}", { status: 503 });
    if (String(url).includes(":generateContent")) { generaciones++; return new Response(JSON.stringify({ error: { message: "quota exceeded" } }), { status: 429 }); }
    return new Response(JSON.stringify({ models: [] }));
  };
  try {
    let e;
    for (let i = 0; i < 10; i++) e = await (await worker.fetch(new Request("http://local/api/estado"), env)).json();
    // Cada pieza se intenta una sola vez: el reintento espera una hora.
    const piezas = e.trabajos.filter((t) => ["pieza_anuncio", "pieza_imagen", "pieza_historia"].includes(t.tipo) && t.estado === "trabajando" && !t.imagen);
    assert.ok(piezas.length >= 1);
    assert.equal(generaciones, piezas.length);
    assert.equal(e.trabajos.find((t) => t.tipo === "pieza_anuncio").estado, "trabajando");
    const errs = await listarErrores({});
    assert.ok(errs.some((x) => x.origen === "disenador" && /quota exceeded/.test(x.detalle) && !/AIza-clave/.test(x.detalle)));
  } finally {
    globalThis.fetch = original;
  }
});

test("el prompt del anuncio pide una pieza llamativa del servicio, con su texto y la paleta de marca", () => {
  const p = promptAnuncio({ tema: PREFIJO_ANUNCIO + TEMAS_SEMANALES[1].tema, semana: "2026-12-07" });
  assert.match(p, /stop the scroll/);
  assert.match(p, /planillas/);
  assert.match(p, new RegExp(TEMAS_SEMANALES[1].anuncio.titular));
  assert.match(p, /#171310.*#FF5C00/);
  assert.match(p, /solvatek\.cl/);
});
