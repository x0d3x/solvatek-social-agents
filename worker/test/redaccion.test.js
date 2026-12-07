import test from "node:test";
import assert from "node:assert/strict";
import { filtroHumano, filtrarHashtags, tieneMarcasIA, copyDetallado, redactarConGemini, elegirModeloTexto, validarTexto, PUNTOS_TEMA } from "../src/redaccion.js";
import { TEMAS_SEMANALES, temasDeLaSemana, crearPlanSemanal, hashContenido } from "../src/cola.js";
import { construirCaption, veredictoPublicador, PALETA_MARCA, promptPiezaPro, promptPiezaMarca } from "../src/publicacion.js";
import { nuevaSimulacion, promptHistoria } from "../src/index.js";

test("filtro humano: quita menciones de IA, muletillas, rayas y formato de chat", () => {
  const sucio = "**En la era digital, tu negocio necesita una web.** Es importante destacar que vende sola — de verdad.\n\n- Rápida\n- Segura\n\n(Texto generado con IA) #IA #Pymes​ Lleva tu negocio al siguiente nivel.";
  const limpio = filtroHumano(sucio);
  assert.equal(tieneMarcasIA(limpio), false, limpio);
  assert.doesNotMatch(limpio, /era digital|importante destacar|—|\*\*|generado|#IA|siguiente nivel/i);
  assert.match(limpio, /^Tu negocio necesita una web\./);
  assert.match(limpio, /▪️ Rápida/);
  assert.match(limpio, /#Pymes/);
  assert.match(limpio, /Haz crecer tu negocio/);
  assert.deepEqual(filtrarHashtags(["#IA", "PymesChile", "ChatGPT", "pymeschile", "Solvatek"]), ["PymesChile", "Solvatek"]);
});

test("el caption que sale a Meta pasa por el filtro", () => {
  const c = construirCaption({ copy: "Tu web vende — o decora. Creado con IA.", hashtags: ["Web", "IA", "Solvatek"] });
  assert.equal(c, "Tu web vende, o decora.\n\n#Web #Solvatek");
});

test("el texto de respaldo es más completo y pasa el veredicto del Publicador", () => {
  for (const t of TEMAS_SEMANALES) {
    assert.ok(PUNTOS_TEMA[t.tema], "puntos para " + t.tema);
    const copy = copyDetallado(t);
    assert.ok(copy.length > t.copy.length + 150, t.tema);
    assert.match(copy, /WhatsApp/);
    const v = veredictoPublicador({ titular: t.titular, copy, hashtags: t.hashtags, imagenUrl: "x", textoEnImagen: t.titular, paleta: PALETA_MARCA });
    assert.equal(v.aprobado, true, t.tema + ": " + v.motivos.map((m) => m.texto).join("; "));
    assert.deepEqual(validarTexto({ titular: t.titular, copy, hashtags: t.hashtags }), [], t.tema);
  }
});

test("los temas ya publicados no vuelven a salir en el plan", () => {
  const publicados = ["Páginas web que venden", "Sistema de gestión para tu empresa", "Que te encuentren en Google"];
  for (const semana of ["2026-12-07", "2026-12-14", "2026-12-21", "2027-01-04"]) {
    const temas = temasDeLaSemana(semana, publicados, { yaPublicados: publicados }).map((t) => t.tema);
    assert.equal(temas.length, 3);
    for (const p of publicados) assert.ok(!temas.includes(p), semana + ": repite " + p);
    // El ganador aporta su eje: entra un tema nuevo del mismo eje.
    assert.ok(temas.some((t) => ["Presencia digital y ventas online", "Gestión y orden interno"].includes(TEMAS_SEMANALES.find((x) => x.tema === t).eje)));
  }
  // Si ya salieron todos, igual hay 3 temas.
  assert.equal(temasDeLaSemana("2026-12-07", [], { yaPublicados: TEMAS_SEMANALES.map((t) => t.tema) }).length, 3);
});

test("el plan usa los textos nuevos del Redactor y no la imagen fija de un post ya publicado", () => {
  const tema = TEMAS_SEMANALES[0];
  const nuevo = { titular: "Tu web puede atender aunque estés cerrado", copy: "x".repeat(400), hashtags: ["Web", "PymesChile", "Solvatek"], modelo: "gemini-pro" };
  const plan = crearPlanSemanal("2026-12-07", { temasGanadores: [tema.tema], textos: { [tema.tema]: nuevo } });
  const pieza = plan.find((t) => t.tipo === "pieza_imagen" && t.tema === tema.tema);
  const copy = plan.find((t) => t.tipo === "copy" && t.tema === tema.tema);
  assert.equal(pieza.detalle, nuevo.titular);
  assert.equal(pieza.imagen, undefined, "la imagen fija lleva el titular viejo");
  assert.equal(copy.detalle, nuevo.copy);
  assert.equal(copy.hash, hashContenido(tema.tema + "|" + nuevo.copy));
  assert.notEqual(copy.hash, hashContenido(tema.tema + "|" + tema.copy));
});

test("Redactor con Gemini: elige el Pro más nuevo, filtra el texto y cae al Flash si el Pro falla", async () => {
  const modelos = { models: [
    { name: "models/gemini-2.5-pro", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-3.1-pro-preview", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-3-pro-image-preview", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] },
  ] };
  const fetchModelos = async () => new Response(JSON.stringify(modelos));
  assert.deepEqual(await elegirModeloTexto("k", { fetchFn: fetchModelos }), { principal: "gemini-3.1-pro-preview", respaldo: "gemini-2.5-flash" });

  const tema = TEMAS_SEMANALES[3];
  const copy = "¿Y si tu tienda siguiera vendiendo a las tres de la mañana?\n\nPiensa en una botillería de Concón — llegan pedidos por Instagram a toda hora y nadie alcanza a responder. Con una tienda online el cliente ve el catálogo, paga y el pedido llega ordenado.\n\nEn la era digital, eso ya no es un lujo.\n\n- Catálogo con stock real\n- Pagos en línea\n- Despacho coordinado\n\nEscríbenos por WhatsApp al +56 9 2065 6862 o entra a solvatek.cl. Texto generado por IA.";
  const llamadas = [];
  const fetchFn = async (url, init) => {
    llamadas.push(String(url));
    if (String(url).includes("3.1-pro")) return new Response(JSON.stringify({ error: { message: "quota" } }), { status: 429 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ titular: "«Tu tienda vende mientras duermes»", copy, hashtags: ["#Ecommerce", "IA", "PymesChile"] }) }] } }] }));
  };
  const r = await redactarConGemini("k", tema, { fetchFn, modelos: { principal: "gemini-3.1-pro-preview", respaldo: "gemini-2.5-flash" } });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.modelo, "gemini-2.5-flash");
  assert.equal(r.titular, "Tu tienda vende mientras duermes");
  assert.deepEqual(r.hashtags, ["Ecommerce", "PymesChile", "Solvatek"]);
  assert.equal(tieneMarcasIA(r.copy), false);
  assert.doesNotMatch(r.copy, /—|era digital|generado/);
  assert.equal(llamadas.length, 2);

  // Un texto con promesas falsas no se usa.
  const malo = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ titular: "Ventas 100% garantizadas", copy: copy.replace("Piensa", "Resultados garantizados. Piensa"), hashtags: ["A", "B", "Solvatek"] }) }] } }] }));
  assert.equal((await redactarConGemini("k", tema, { fetchFn: malo, modelos: { principal: "m", respaldo: "m" } })).ok, false);
});

test("prompt del Diseñador para Gemini Pro: brief completo con la marca; las historias quedan igual", () => {
  const p = promptPiezaPro({ titular: "Tu web vende de noche", tema: "Páginas web que venden", eje: "Presencia digital y ventas online" });
  for (const x of ["#171310", "#FF5C00", "\"Tu web vende de noche\"", "solvatek.cl", "EXACTLY", "DO NOT INCLUDE", "4:5"]) assert.ok(p.includes(x), x);
  const t = TEMAS_SEMANALES[0];
  assert.equal(promptHistoria({ tema: "Historia · " + t.tema, detalle: "Frase" }), promptPiezaMarca({ titular: "Frase", tema: t.tema, eje: t.eje, escena: t.anuncio.escena, formato: "historia" }));
});

test("la simulación no repite posts ya publicados en la cuenta", async () => {
  const kv = new Map();
  const historial = ["Páginas web que venden", "Sistema de gestión para tu empresa", "Que te encuentren en Google", "Tu tienda online vendiendo 24/7"]
    .map((tema, i) => ({ tema, mediaId: "m" + i, fechaISO: "2026-12-0" + (i + 1) + "T12:00:00Z", formato: "post", metricas: { alcance: 100 - i, interacciones: 10 - i } }));
  kv.set("metricas:historial", JSON.stringify(historial));
  const env = { CONTROL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } };
  for (let i = 0; i < 4; i++) {
    const sim = await nuevaSimulacion(env, { fetchFn: async () => new Response("{}", { status: 500 }) });
    const temas = sim.posts.map((p) => p.tema);
    assert.equal(temas.length, 3);
    for (const h of historial) assert.ok(!temas.includes(h.tema), `simulación ${i + 1} repite «${h.tema}»`);
    for (const p of sim.posts) assert.ok(p.copy.length >= 350, "post con texto completo");
  }
});
