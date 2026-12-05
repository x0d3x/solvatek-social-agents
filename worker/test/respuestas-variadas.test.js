import { test } from "node:test";
import assert from "node:assert/strict";
import { RESPUESTAS, respuestaParaComentario, respuestaSegura, procesarComentarios, maxRepeticiones, WHATSAPP_SOLVATEK } from "../src/interaccion.js";
import { evaluarRiesgo } from "../src/vigia.js";
import { validarConfig } from "../src/config.js";

test("respuestas: cada tipo tiene 6 versiones distintas, seguras y sin precios", () => {
  for (const [clase, lista] of Object.entries(RESPUESTAS)) {
    assert.equal(lista.length, 6, clase);
    assert.equal(new Set(lista).size, lista.length, `${clase}: sin versiones repetidas`);
    for (const t of lista) assert.ok(respuestaSegura(t), `${clase}: pasa al Guardián: ${t}`);
    if (clase === "comercial" || clase === "consulta") for (const t of lista) assert.ok(t.includes(WHATSAPP_SOLVATEK), `${clase}: lleva el WhatsApp`);
  }
});

test("respuestas: se usa la versión menos repetida del día", () => {
  const usos = {};
  for (let n = 0; n < 12; n++) {
    const r = respuestaParaComentario({ id: "c" + n, texto: "Me interesa cotizar una web" }, { usos });
    usos[r.variante] = (usos[r.variante] || 0) + 1;
  }
  assert.deepEqual(Object.values(usos).sort(), [2, 2, 2, 2, 2, 2], "12 respuestas comerciales: cada versión 2 veces");
  assert.equal(maxRepeticiones(usos), 2);
});

test("Interacción: varias respuestas en una ronda salen con textos distintos y quedan contadas", async () => {
  const enviados = [];
  const fetchFn = async (url, init = {}) => {
    if (init.body) { enviados.push(new URLSearchParams(init.body).get("message")); return new Response(JSON.stringify({ id: "r" + enviados.length })); }
    return new Response(JSON.stringify({ data: [1, 2, 3, 4, 5, 6].map((n) => ({ id: "c" + n, text: "¿Cuánto cuesta una web?", username: "cliente" + n })) }));
  };
  const r = await procesarComentarios({ token: "t", fetchFn, mediaIds: ["m1"], registro: null, fechaHoy: "2026-12-05", tope: 20 });
  assert.equal(r.resumen.respondidos, 6);
  assert.equal(new Set(enviados).size, 6, "ningún texto se repitió");
  assert.equal(maxRepeticiones(r.registro.usos), 1);
  // Al día siguiente el conteo parte de cero.
  const otro = await procesarComentarios({ token: "t", fetchFn: async () => new Response(JSON.stringify({ data: [] })), mediaIds: ["m1"], registro: r.registro, fechaHoy: "2026-12-06" });
  assert.deepEqual(otro.registro.usos, {});
});

test("Vigía: una misma respuesta usada más de 3 veces en el día da atención", () => {
  const config = validarConfig({}).config;
  assert.equal(evaluarRiesgo({}, config, { respuestasIguales: 3 }).nivel, "ok");
  const r = evaluarRiesgo({}, config, { respuestasIguales: 4 });
  assert.equal(r.nivel, "atencion");
  assert.match(r.alertas[0].texto, /misma respuesta automática se usó 4 veces/);
});
