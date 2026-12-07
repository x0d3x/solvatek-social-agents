import test from "node:test";
import assert from "node:assert/strict";
import { proximoTurno, validarConfig } from "../src/config.js";
import { queFaltaParaPublicar } from "../src/index.js";
import { crearPlanSemanal } from "../src/cola.js";

const config = validarConfig({}).config;

test("próximo turno: primera vuelta del cron dentro del horario y con 4 h desde el último post", () => {
  // Lunes 2026-12-07 07:10 Santiago (10:10 UTC): abre a las 09:00 → 12:00 UTC.
  assert.equal(proximoTurno(config, [], new Date("2026-12-07T10:10:00Z")).toISOString(), "2026-12-07T12:00:00.000Z");
  // Post a las 12:00 UTC: el siguiente cumple 4 h → 16:00 UTC.
  assert.equal(proximoTurno(config, ["2026-12-07T12:00:00Z"], new Date("2026-12-07T12:05:00Z")).toISOString(), "2026-12-07T16:00:00.000Z");
  // Domingo libre: sábado 21:30 Santiago → lunes 09:00.
  assert.equal(proximoTurno(config, [], new Date("2026-12-13T00:40:00Z")).toISOString(), "2026-12-14T12:00:00.000Z");
});

test("estado «Esperando»: explica qué falta para el próximo post", () => {
  const plan = crearPlanSemanal("2026-12-07", { yaPublicados: ["Páginas web que venden", "Sistema de gestión para tu empresa", "Que te encuentren en Google"] });
  assert.match(queFaltaParaPublicar({ pausado: true, trabajos: plan }), /reanudes el sistema/);
  assert.match(queFaltaParaPublicar({ trabajos: plan }, ["disenador"]), /Diseñador genere la imagen.*en pausa/);
  const conImagen = plan.map((t) => (t.tipo === "pieza_imagen" ? { ...t, imagen: "media/x", estado: "aprobado" } : t));
  assert.match(queFaltaParaPublicar({ trabajos: conImagen }), /Redactor escriba el texto/);
  const listo = plan.map((t, i) => (t.tipo === "publicacion" && i < 6 ? { ...t, estado: "aprobado" } : t));
  assert.match(queFaltaParaPublicar({ trabajos: listo }, [], { horario: { ok: false, motivo: "fuera del horario 09:00–21:00" } }), /su turno: fuera del horario/);
  assert.match(queFaltaParaPublicar({ trabajos: listo }, ["publicador"]), /reanudes al Publicador/);
  assert.match(queFaltaParaPublicar({ trabajos: plan.map((t) => (t.tipo === "publicacion" ? { ...t, estado: "publicado" } : t)) }), /próxima semana/);
});

test("contador del panel: con el Publicador en pausa igual muestra cuánto falta para el turno", async () => {
  await import("../../panel/timer.js");
  const ahora = Date.parse("2026-12-07T13:44:30Z");
  const base = { cuando: "2026-12-07T16:00:00.000Z", zona: "America/Santiago", esperando: "que reanudes al Publicador" };
  const enPausa = globalThis.textoProximaPublicacion({ ...base, pausa: "el Publicador está en pausa" }, ahora);
  assert.match(enPausa.texto, /^· Próximo turno en 02:15:30 \(.*13:00\) · no sale mientras el Publicador está en pausa · Esperando: que reanudes al Publicador$/);
  assert.equal(enPausa.pausa, true);
  const activo = globalThis.textoProximaPublicacion({ ...base, pausa: null }, ahora);
  assert.match(activo.texto, /^· Próxima publicación en 02:15:30 \(/);
  assert.equal(activo.pausa, false);
  assert.match(globalThis.textoProximaPublicacion({ ...base, cuando: null, pausa: "el sistema está en pausa" }, ahora).texto, /sin turno en los próximos días · no sale mientras el sistema está en pausa/);
  assert.match(globalThis.textoProximaPublicacion({ ...base, pausa: null }, Date.parse(base.cuando)).texto, /: ahora \(/);
  assert.equal(globalThis.textoProximaPublicacion(null).texto, "");
});
