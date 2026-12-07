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
