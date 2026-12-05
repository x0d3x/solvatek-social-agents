import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker, { ejecutarPublicacion, ejecutarProspeccion, generarConMotores } from "../src/index.js";
import { almacenMemoria, _vaciarMemoria } from "../src/almacen.js";
import { listarErrores, _vaciarErrores } from "../src/errores.js";
import { TEMAS_SEMANALES } from "../src/cola.js";
import { veredictoPublicador, PALETA_MARCA } from "../src/publicacion.js";
import { detectarFormato } from "../src/formato-imagen.js";

beforeEach(() => { _vaciarMemoria(); _vaciarErrores(); });

function kvDe(inicial = {}) {
  const kv = new Map(Object.entries(inicial));
  return { kv, CONTROL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } };
}
async function api(env, ruta, cuerpo) {
  const init = cuerpo === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) };
  const r = await worker.fetch(new Request("http://local" + ruta, init), env);
  return { status: r.status, datos: await r.json().catch(() => null) };
}
// Graph API de mentira: registra cada llamada y responde como Meta.
function metaFalsa() {
  const llamadas = [];
  const fetchFn = async (url, init = {}) => {
    const u = String(url);
    llamadas.push({ url: u, body: init.body ? String(init.body) : "" });
    if (u.includes("/media_publish")) return new Response(JSON.stringify({ id: "ig-media-1" }));
    if (u.includes("/media")) return new Response(JSON.stringify({ id: "contenedor-1" }));
    if (u.includes("permalink")) return new Response(JSON.stringify({ permalink: "https://www.instagram.com/p/abc/" }));
    if (u.includes("/photos")) return new Response(JSON.stringify({ id: "foto-1", post_id: "pagina_post-1" }));
    return new Response(JSON.stringify({}));
  };
  return { llamadas, fetchFn };
}
// Deja un post listo para el Publicador: genera las piezas sin plantilla y,
// como lo orgánico no espera aprobación (regla B.1), el post queda «aprobado» solo.
async function postAprobado(env) {
  await api(env, "/api/pausa", { pausar: false });
  const sinImagen = (await api(env, "/api/trabajos")).datos.filter((t) => t.tipo === "pieza_imagen" && !t.imagen);
  await almacenMemoria.guardarTrabajos(sinImagen.map((t) => ({ ...t, estado: "trabajando", imagen: "media/" + t.id, motivoRechazo: undefined })), { reemplazar: true });
  // Bytes con la firma de un JPEG real (FF D8 FF E0).
  for (const t of sinImagen) await env.CONTROL.put("imagen:" + t.id, JSON.stringify({ mime: "image/jpeg", data: "/9j/4AAQ" }));
  const trabajos = (await api(env, "/api/trabajos")).datos;
  const tema = (sinImagen[0] || trabajos.find((x) => x.tipo === "pieza_imagen")).tema;
  // Solo queda un post en la cola del Publicador para la prueba.
  const otros = trabajos.filter((x) => x.tipo === "publicacion" && x.tema !== tema);
  await almacenMemoria.guardarTrabajos(otros.map((t) => ({ ...t, estado: "rechazado" })), { reemplazar: true });
  const post = (await api(env, "/api/trabajos")).datos.find((x) => x.tema === tema && x.tipo === "publicacion");
  assert.equal(post.estado, "aprobado", "el post pasa solo al Publicador, sin pedir aprobación");
  assert.equal((await api(env, "/api/aprobaciones")).datos.some((x) => x.tipo === "publicacion"), false);
  return post;
}
const MEDIODIA_SANTIAGO = new Date("2026-12-07T15:00:00Z"); // lunes 12:00 en Santiago
const NOCHE_SANTIAGO = new Date("2026-12-08T03:00:00Z"); // 00:00 en Santiago

test("un post listo sin token de Meta queda esperando con el motivo y en Errores", async () => {
  const env = kvDe();
  const post = await postAprobado(env);
  const r = await ejecutarPublicacion(env, { ahora: MEDIODIA_SANTIAGO });
  assert.equal(r.ok, false);
  const t = (await api(env, "/api/trabajos")).datos.find((x) => x.id === post.id);
  assert.equal(t.estado, "aprobado");
  assert.match(t.esperaIntervalo, /token de la Página de Meta/);
  assert.ok((await listarErrores({})).some((e) => e.origen === "publicador"));
});

test("con token, el Publicador publica en Instagram y Facebook, guarda el link y borra la imagen generada", async () => {
  const env = kvDe();
  const post = await postAprobado(env);
  await env.CONTROL.put("clave:instagram", "EAA-token-de-prueba-123456");
  // De noche espera la ventana; al mediodía el cron lo publica.
  const { llamadas, fetchFn } = metaFalsa();
  const espera = await ejecutarPublicacion(env, { ahora: NOCHE_SANTIAGO, fetchFn, baseUrl: "https://panel.test" });
  assert.equal(espera.resumen.enEspera, 1, JSON.stringify(espera) + JSON.stringify(await listarErrores({})));
  assert.equal(llamadas.filter((l) => l.body).length, 0, "de noche no envía nada a Meta (solo lee la cuenta)");
  assert.match((await api(env, "/api/trabajos")).datos.find((x) => x.id === post.id).esperaIntervalo, /ventana/);

  const r = await ejecutarPublicacion(env, { ahora: MEDIODIA_SANTIAGO, fetchFn, baseUrl: "https://panel.test" });
  assert.equal(r.resumen.publicados, 1, JSON.stringify(await listarErrores({})));
  const trabajos = (await api(env, "/api/trabajos")).datos;
  const pub = trabajos.find((x) => x.id === post.id);
  assert.equal(pub.estado, "publicado");
  assert.equal(pub.link, "https://www.instagram.com/p/abc/");
  assert.equal(pub.publicacionId, "ig-media-1");
  assert.equal(pub.esperaIntervalo, undefined);
  // Meta recibió la imagen pública del panel y el copy con hashtags.
  const contenedor = llamadas.find((l) => l.url.endsWith("/media"));
  assert.match(contenedor.body, /image_url=https%3A%2F%2Fpanel\.test%2F/);
  assert.match(decodeURIComponent(contenedor.body), /#Solvatek/);
  // La pieza generada se borra tras publicar; queda en el historial de Métricas.
  const pieza = trabajos.find((x) => x.tema === post.tema && x.tipo === "pieza_imagen");
  assert.ok(!String(pieza.imagen || "").startsWith("media/"), "la pieza generada ya no apunta a su imagen");
  assert.equal(env.kv.has("imagen:" + pieza.id), false);
  assert.equal(JSON.parse(env.kv.get("metricas:historial")).length, 1);
  // No se publica dos veces.
  const otra = await ejecutarPublicacion(env, { ahora: new Date(MEDIODIA_SANTIAGO.getTime() + 5 * 3600e3), fetchFn, baseUrl: "https://panel.test" });
  assert.equal(otra.sinPendientes, true);
});

test("en pausa el Publicador no publica nada", async () => {
  const env = kvDe();
  await postAprobado(env);
  await env.CONTROL.put("clave:instagram", "EAA-token-de-prueba-123456");
  await api(env, "/api/pausa", { pausar: true });
  const { llamadas, fetchFn } = metaFalsa();
  const r = await ejecutarPublicacion(env, { ahora: MEDIODIA_SANTIAGO, fetchFn });
  assert.equal(r.omitido, "sistema en pausa");
  assert.equal(llamadas.filter((l) => l.body).length, 0, "de noche no envía nada a Meta (solo lee la cuenta)");
});

test("las imágenes de las piezas se sirven públicas en /media (Meta las descarga)", async () => {
  const env = kvDe({ "imagen:p1": JSON.stringify({ mime: "image/jpeg", data: "AAAA" }), "img:viejo": "AAAA", "img:viejo:mime": "image/png" });
  const r = await worker.fetch(new Request("http://local/media/p1"), env);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "image/jpeg");
  const viejo = await worker.fetch(new Request("http://local/media/viejo"), env);
  assert.equal(viejo.headers.get("content-type"), "image/png");
  assert.equal((await worker.fetch(new Request("http://local/media/no-existe"), env)).status, 404);
});

test("formulario del sitio: valida, exige el secreto y el panel solo muestra contactos de Chile", async () => {
  const env = { ...kvDe(), WEBHOOK_WEB_SECRET: "s3creto" };
  const enviar = (cuerpo, secreto = "s3creto") => worker.fetch(new Request("http://local/api/web/contacto", { method: "POST", headers: { "content-type": "application/json", "x-webhook-secret": secreto }, body: JSON.stringify(cuerpo) }), env);
  assert.equal((await enviar({ nombre: "Ana", email: "ana@pyme.cl", mensaje: "Quiero una web" }, "otro")).status, 401);
  assert.equal((await enviar({ nombre: "", email: "x", mensaje: "" })).status, 400);
  assert.equal((await enviar({ nombre: "Ana", email: "ana@pyme.cl", mensaje: "Quiero una web para mi tienda", pais: "CL" })).status, 200);
  assert.equal((await enviar({ nombre: "Bob", email: "bob@x.com", mensaje: "Hello there friend", pais: "US" })).status, 200);
  const e = (await api(env, "/api/estado")).datos;
  assert.equal(e.contactosWeb.length, 1);
  assert.equal(e.contactosWeb[0].nombre, "Ana");
});

test("sin la API de Google Maps la búsqueda de clientes avisa qué falta", async () => {
  const r = await ejecutarProspeccion(kvDe());
  assert.equal(r.ok, false);
  assert.match(r.error, /Google Maps/);
});

test("el Diseñador usa FLUX de Cloudflare primero y Gemini si falla", async () => {
  const conAI = await generarConMotores({ AI: { run: async () => ({ image: "QUJD" }) } }, "prompt");
  assert.equal(conAI.ok, true);
  assert.match(conAI.motor, /FLUX/);
  const sinNada = await generarConMotores({ ...kvDe(), AI: { run: async () => { throw new Error("capacidad"); } } }, "prompt");
  assert.equal(sinNada.ok, false);
  assert.match(sinNada.error, /FLUX de Cloudflare falló: capacidad/);
  assert.match(sinNada.error, /Gemini no tiene API/);
});

test("Gemini es el motor principal de imágenes; FLUX de Cloudflare queda de respaldo", async () => {
  const fetchOriginal = globalThis.fetch;
  let geminiFalla = false;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes(":generateContent")) return geminiFalla
      ? new Response(JSON.stringify({ error: { message: "cuota agotada" } }), { status: 429 })
      : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "R0VN" } }] } }] }));
    if (u.includes("/models")) return new Response(JSON.stringify({ models: [{ name: "models/gemini-2.5-flash-image", supportedGenerationMethods: ["generateContent"] }] }));
    throw new Error("red no esperada: " + u);
  };
  try {
    let fluxLlamado = 0;
    const env = { ...kvDe({ "clave:gemini": "AIza-clave-de-prueba" }), AI: { run: async () => { fluxLlamado++; return { image: "QUJD" }; } } };
    const r = await generarConMotores(env, "prompt");
    assert.equal(r.ok, true);
    assert.match(r.motor, /^Gemini/);
    assert.equal(r.imagen, "R0VN");
    assert.equal(fluxLlamado, 0, "con Gemini funcionando no se usa FLUX");
    geminiFalla = true;
    const respaldo = await generarConMotores(env, "prompt");
    assert.equal(respaldo.ok, true);
    assert.match(respaldo.motor, /FLUX.*respaldo/);
    assert.equal(fluxLlamado, 1);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test("los 15 temas del plan pasan el veredicto del Publicador", () => {
  assert.equal(TEMAS_SEMANALES.length, 15);
  for (const t of TEMAS_SEMANALES) {
    const v = veredictoPublicador({ titular: t.titular, copy: t.copy, hashtags: t.hashtags, imagenUrl: "https://x/y", textoEnImagen: t.titular, paleta: PALETA_MARCA });
    assert.equal(v.aprobado, true, t.tema + ": " + v.motivos.map((m) => m.texto).join("; "));
  }
});

// --- Formato de la imagen: Instagram solo publica JPEG ---
const PNG_B64 = "iVBORw0KGgoAAAAN"; // firma de un PNG real
const imagesFalso = (convertidas) => ({
  input: () => ({ output: async (o) => { convertidas.push(o.format); return { response: () => new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])) }; } }),
});
async function postConPng(env) {
  const post = await postAprobado(env);
  const pieza = (await api(env, "/api/trabajos")).datos.find((x) => x.tema === post.tema && x.tipo === "pieza_imagen");
  await env.CONTROL.put("imagen:" + pieza.id, JSON.stringify({ mime: "image/jpeg", data: PNG_B64 }));
  await env.CONTROL.put("clave:instagram", "EAA-token-de-prueba-123456");
  return post;
}

test("formato: reconoce la imagen por sus primeros bytes, no por lo que dice el generador", () => {
  const b = (...x) => new Uint8Array(x);
  assert.equal(detectarFormato(b(0xff, 0xd8, 0xff, 0xe0)), "image/jpeg");
  assert.equal(detectarFormato(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), "image/png");
  assert.equal(detectarFormato(b(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50)), "image/webp");
  assert.equal(detectarFormato(b(0x47, 0x49, 0x46, 0x38)), "image/gif");
  assert.equal(detectarFormato(b(1, 2, 3)), null);
});

test("Publicador: una imagen PNG se convierte a JPEG antes de subirla a Instagram y Facebook", async () => {
  const env = kvDe();
  const convertidas = [];
  env.IMAGES = imagesFalso(convertidas);
  const post = await postConPng(env);
  const { llamadas, fetchFn } = metaFalsa();
  const r = await ejecutarPublicacion(env, { ahora: MEDIODIA_SANTIAGO, fetchFn, baseUrl: "https://panel.test" });
  assert.equal(r.resumen.publicados, 1, JSON.stringify(await listarErrores({})));
  assert.deepEqual(convertidas, ["image/jpeg"]);
  const jpg = "https://panel.test/media/" + encodeURIComponent("jpg-" + post.id);
  const ig = llamadas.find((l) => l.url.endsWith("/media") && l.body);
  assert.match(decodeURIComponent(ig.body), new RegExp("image_url=" + jpg.replace(/[.?/]/g, "\$&")));
  const fb = llamadas.find((l) => l.url.endsWith("/photos") && l.body);
  assert.ok(decodeURIComponent(fb.body).includes(jpg), "Facebook recibe el mismo JPEG");
  assert.equal(env.kv.has("imagen:jpg-" + post.id), false, "la copia en JPEG se borra tras publicar");
});

test("Publicador: la copia en JPEG se sirve como image/jpeg en /media", async () => {
  const env = kvDe({ "imagen:jpg-x": JSON.stringify({ mime: "image/jpeg", data: "/9j/4AAQ" }), "imagen:mal": JSON.stringify({ mime: "image/jpeg", data: PNG_B64 }) });
  assert.equal((await worker.fetch(new Request("http://local/media/jpg-x"), env)).headers.get("content-type"), "image/jpeg");
  assert.equal((await worker.fetch(new Request("http://local/media/mal"), env)).headers.get("content-type"), "image/png", "dice el formato real");
});

test("Publicador: si un PNG no se puede convertir, el post espera y avisa (no sube un formato que Instagram rechaza)", async () => {
  const env = kvDe();
  const post = await postConPng(env);
  const { llamadas, fetchFn } = metaFalsa();
  const r = await ejecutarPublicacion(env, { ahora: MEDIODIA_SANTIAGO, fetchFn, baseUrl: "https://panel.test" });
  assert.equal(r.resumen.publicados, 0);
  assert.equal(llamadas.filter((l) => l.body).length, 0, "no se envió nada a Meta");
  const t = (await api(env, "/api/trabajos")).datos.find((x) => x.id === post.id);
  assert.equal(t.estado, "aprobado");
  assert.match(t.esperaIntervalo, /está en PNG, Instagram solo acepta JPEG/);
  assert.ok((await listarErrores({})).some((e) => /PNG/.test(e.mensaje)));
});
