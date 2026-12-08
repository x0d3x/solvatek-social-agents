import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { revisarAntesDeDisenar, crearPiezasPendientes, ESPERA_REVISION } from "../src/index.js";
import { crearPlanSemanal, hashContenido } from "../src/cola.js";
import { almacenMemoria, _vaciarMemoria } from "../src/almacen.js";
import { postRepetido } from "../src/vigia.js";
import { _vaciarLog } from "../src/log.js";
import { _vaciarErrores } from "../src/errores.js";

const SEMANA = "2027-03-01";
function kvDe(inicial = {}) {
  const kv = new Map(Object.entries(inicial));
  return { kv, CONTROL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } };
}
const COPY_NUEVO = "¿Cuántos clientes te escriben fuera de horario y nunca reciben respuesta?\n\nUna ferretería de Quilpué recibía consultas por Instagram a las once de la noche y las contestaba al otro día, cuando el cliente ya había comprado en otra parte. Con un catálogo en línea y respuestas ordenadas, el cliente ve precios y stock a cualquier hora.\n\n- Catálogo con stock real\n- Consultas respondidas el mismo día\n- Pedidos ordenados por canal\n\nEscríbenos por WhatsApp al +56 9 2065 6862 o entra a solvatek.cl.";
// Gemini de mentira: lista de modelos y un texto nuevo y válido.
function geminiFalso(titular = "Tu cliente pregunta de noche: ¿quién le responde?") {
  const llamadas = [];
  const fetchFn = async (url) => {
    const u = String(url);
    llamadas.push(u);
    if (u.includes("/models?")) return new Response(JSON.stringify({ models: [{ name: "models/gemini-2.5-flash" }] }));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ titular, copy: COPY_NUEVO, hashtags: ["PymesChile", "TiendaOnline", "Solvatek"] }) }] } }] }));
  };
  return { fetchFn, llamadas };
}
async function sembrar() {
  const plan = crearPlanSemanal(SEMANA);
  await almacenMemoria.guardarTrabajos(plan);
  const temas = [...new Set(plan.filter((t) => t.tipo === "pieza_imagen").map((t) => t.tema))];
  const de = (tema, tipo) => plan.find((t) => t.tema === tema && t.tipo === tipo);
  return { plan, temas, de };
}
const leer = async () => almacenMemoria.listarTrabajos(SEMANA);

beforeEach(() => { _vaciarMemoria(); _vaciarLog(); _vaciarErrores(); });

test("postRepetido: titular, texto del Redactor, hash y otros posts de la semana", () => {
  const base = { titular: "Tu web vende de noche", copy: "Una botillería de Concón recibe pedidos a toda hora y nadie responde a tiempo.", hash: "h1" };
  assert.equal(postRepetido(base, {}), null);
  assert.match(postRepetido(base, { hashes: ["h1"] }), /ya se publicó/);
  assert.match(postRepetido(base, { titulares: ["TU WEB vende de noche"] }), /titular/);
  assert.match(postRepetido(base, { posts: [{ caption: base.copy + "\n\n#Solvatek", permalink: "https://instagram.com/p/x" }] }), /texto del Redactor ya está en Instagram/);
  assert.match(postRepetido(base, { copys: [base.copy] }), /texto del Redactor ya se publicó/);
  assert.match(postRepetido(base, { otros: [{ titular: "Otro", copy: base.copy }] }), /mismo texto del Redactor/);
  assert.match(postRepetido(base, { otros: [{ titular: base.titular, copy: "otro texto distinto" }] }), /otro post de la semana/);
});

test("post que ya existe: se quita esa versión, el Redactor escribe otra y recién ahí se diseña", async () => {
  const { temas, de } = await sembrar();
  const [repetido, otro] = temas;
  const copyViejo = de(repetido, "copy").detalle;
  const env = kvDe({ "clave:gemini": "k", "vigia:captions": JSON.stringify({ posts: [{ caption: copyViejo, permalink: "https://instagram.com/p/viejo" }] }) });
  const antes = (await leer()).map((t) => t.id);
  const { fetchFn } = geminiFalso();
  const r = await revisarAntesDeDisenar(env, SEMANA, { fetchFn });
  assert.equal(r.rehechos, 1);
  const ahora = await leer();
  assert.deepEqual(ahora.map((t) => t.id), antes, "el orden de la cola no cambia");
  const pieza = ahora.find((t) => t.tema === repetido && t.tipo === "pieza_imagen");
  const copy = ahora.find((t) => t.tema === repetido && t.tipo === "copy");
  assert.equal(pieza.detalle, "Tu cliente pregunta de noche: ¿quién le responde?");
  assert.equal(pieza.estado, "trabajando");
  assert.notEqual(copy.detalle, copyViejo);
  assert.match(copy.detalle, /ferretería de Quilpué/);
  const hash = hashContenido(repetido + "|" + copy.detalle);
  for (const t of ahora.filter((x) => x.tema === repetido)) assert.equal(t.hash, hash);
  // El otro post no se toca.
  assert.equal(ahora.find((t) => t.tema === otro && t.tipo === "copy").detalle, de(otro, "copy").detalle);
  // Ya no está repetido: una segunda revisión no cambia nada.
  assert.equal((await revisarAntesDeDisenar(env, SEMANA, { fetchFn })).rehechos, 0);
});

test("sin Redactor (sin Gemini) el post repetido no se diseña; con Gemini se rehace", async () => {
  const { temas, de } = await sembrar();
  const repetido = temas[0];
  const env = kvDe({ "vigia:captions": JSON.stringify({ posts: [{ caption: de(repetido, "copy").detalle }] }) });
  const r = await revisarAntesDeDisenar(env, SEMANA, { fetchFn: geminiFalso().fetchFn });
  assert.equal(r.enEspera, 1);
  const pieza = (await leer()).find((t) => t.tema === repetido && t.tipo === "pieza_imagen");
  assert.equal(pieza.estado, "bloqueado");
  assert.equal(pieza.motivoRechazo, ESPERA_REVISION);
  // El Diseñador no genera nada (tampoco hay motor, pero la pieza ni siquiera es candidata).
  await crearPiezasPendientes(env, SEMANA);
  assert.equal((await leer()).find((t) => t.id === pieza.id).imagen, undefined);
  // Llega la clave de Gemini: en la próxima ronda se reescribe y vuelve al Diseñador.
  env.kv.set("clave:gemini", "k");
  assert.equal((await revisarAntesDeDisenar(env, SEMANA, { fetchFn: geminiFalso().fetchFn })).rehechos, 1);
  const despues = (await leer()).find((t) => t.id === pieza.id);
  assert.equal(despues.estado, "trabajando");
  assert.equal(despues.motivoRechazo, undefined);
});

test("si el Diseñador ya había hecho la pieza de un post repetido, se borra su imagen y la cadena vuelve a empezar", async () => {
  const { temas, de } = await sembrar();
  const repetido = temas[0];
  const pieza = de(repetido, "pieza_imagen");
  await almacenMemoria.reescribirTrabajos((await leer()).map((t) => t.tema !== repetido ? t
    : t.tipo === "pieza_imagen" ? { ...t, imagen: "media/" + t.id, estado: "aprobado" }
    : t.tipo === "revision" || t.tipo === "publicacion" ? { ...t, estado: "aprobado" } : t));
  const env = kvDe({ "clave:gemini": "k", ["imagen:" + pieza.id]: "{}", "vigia:captions": JSON.stringify({ posts: [{ caption: de(repetido, "copy").detalle }] }) });
  assert.equal((await revisarAntesDeDisenar(env, SEMANA, { fetchFn: geminiFalso().fetchFn })).rehechos, 1);
  const ahora = (await leer()).filter((t) => t.tema === repetido);
  assert.equal(env.kv.has("imagen:" + pieza.id), false, "la imagen repetida se borra");
  const p = ahora.find((t) => t.tipo === "pieza_imagen");
  assert.equal(p.imagen, undefined);
  assert.equal(p.estado, "trabajando");
  assert.equal(ahora.find((t) => t.tipo === "revision").estado, "en_cola");
  assert.equal(ahora.find((t) => t.tipo === "publicacion").estado, "en_cola");
});

test("un titular ya usado en un post publicado (historial) cuenta como existente", async () => {
  const { temas, de } = await sembrar();
  const [a] = temas;
  const env = kvDe({ "clave:gemini": "k", "metricas:historial": JSON.stringify([{ tema: "otro", titular: de(a, "pieza_imagen").detalle, formato: "post", fechaISO: "2026-01-01T00:00:00Z" }]) });
  const r = await revisarAntesDeDisenar(env, SEMANA, { fetchFn: geminiFalso().fetchFn });
  assert.equal(r.rehechos, 1);
  assert.notEqual((await leer()).find((t) => t.tema === a && t.tipo === "pieza_imagen").detalle, de(a, "pieza_imagen").detalle);
});

test("el Simulador muestra la revisión antes del diseño y no da por publicable un post que ya existe", async () => {
  const { simularProduccion } = await import("../src/index.js");
  const plan = crearPlanSemanal(SEMANA);
  const pieza = plan.find((t) => t.tipo === "pieza_imagen");
  const copy = plan.find((t) => t.tema === pieza.tema && t.tipo === "copy");
  const env = kvDe({ "vigia:captions": JSON.stringify({ posts: [{ caption: copy.detalle }] }) });
  const sim = await simularProduccion(env, { trabajos: plan, semana: SEMANA, agentesActivos: true });
  const repetido = sim.posts.find((p) => p.tema === pieza.tema);
  const paso = repetido.pasos.find((x) => x[0] === "Guardián: antes del diseño");
  assert.equal(paso[2], false);
  assert.match(paso[1], /ya existe/);
  const otro = sim.posts.find((p) => p.tema !== pieza.tema);
  assert.equal(otro.pasos.find((x) => x[0] === "Guardián: antes del diseño")[2], true);
});

test("Cargar en Aprobaciones: con todo en pausa, rehace el repetido, diseña y deja posts e historias esperando aprobación sin publicar", async () => {
  const { cargarEnAprobacion } = await import("../src/index.js");
  const { AGENTES } = await import("../src/cola.js");
  const { temas, de } = await sembrar();
  const repetido = temas[0];
  const copyViejo = de(repetido, "copy").detalle;
  const env = {
    ...kvDe({
      "clave:gemini": "k",
      agentes_pausados: JSON.stringify(AGENTES.map((a) => a.id)),
      "vigia:captions": JSON.stringify({ posts: [{ caption: copyViejo }] }),
    }),
    AI: { run: async () => ({ image: "QUJD" }) },
  };
  const g = geminiFalso();
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = g.fetchFn; // las imágenes de Gemini fallan aquí y sale FLUX
  try {
    const r = await cargarEnAprobacion(env, SEMANA, { fetchFn: g.fetchFn });
    assert.equal(r.ok, true);
    assert.equal(r.rehechos, 1);
    assert.equal(r.sinImagen, 0);
    const ahora = await leer();
    // Los 3 posts y las 3 historias esperan tu aprobación; nada se publicó.
    assert.equal(ahora.filter((t) => t.tipo === "publicacion" && t.estado === "esperando_aprobacion").length, 3);
    assert.equal(ahora.filter((t) => t.tipo === "publicacion_historia" && t.estado === "esperando_aprobacion").length, 3);
    assert.equal(ahora.filter((t) => t.estado === "publicado").length, 0);
    assert.equal(g.llamadas.some((u) => u.includes("graph.facebook.com")), false);
    // El repetido tiene texto nuevo e imagen nueva.
    const copy = ahora.find((t) => t.tema === repetido && t.tipo === "copy");
    assert.notEqual(copy.detalle, copyViejo);
    assert.ok(ahora.find((t) => t.tema === repetido && t.tipo === "pieza_imagen").imagen);
    // El anuncio no entra.
    assert.equal(ahora.filter((t) => String(t.tema).startsWith("Anuncio · ") && t.estado === "esperando_aprobacion").length, 0);
    // Las pausas reales no cambian.
    assert.equal(JSON.parse(env.kv.get("agentes_pausados")).length, AGENTES.length);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});
