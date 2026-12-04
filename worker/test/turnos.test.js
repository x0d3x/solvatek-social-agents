import { test } from "node:test";
import assert from "node:assert/strict";
import { proximaRonda, calcularTurnos, estadoInicial, sincronizarAgentes } from "../src/cola.js";

test("la próxima ronda es el lunes 12:00 UTC siguiente", () => {
  assert.equal(proximaRonda(new Date("2026-12-04T15:00:00Z")).toISOString(), "2026-12-07T12:00:00.000Z"); // viernes
  assert.equal(proximaRonda(new Date("2026-12-07T11:59:00Z")).toISOString(), "2026-12-07T12:00:00.000Z"); // lunes antes
  assert.equal(proximaRonda(new Date("2026-12-07T12:00:00Z")).toISOString(), "2026-12-14T12:00:00.000Z"); // lunes justo
});

const ahora = new Date("2026-12-04T15:00:00Z");
function estadoCon(cambiar) {
  const e = estadoInicial("2026-11-30");
  cambiar(e);
  return calcularTurnos(sincronizarAgentes(e), { ahora });
}
const de = (e, id) => e.agentes.find((a) => a.id === id).vuelve;

test("en pausa o en inicio fresco ningún agente tiene cuenta regresiva", () => {
  for (const e of [estadoCon((e) => { e.pausado = true; }), estadoCon((e) => { e.inicioFresco = true; e.trabajos = []; })])
    for (const a of e.agentes) assert.equal(a.vuelve.hasta, null, a.id);
  assert.match(de(estadoCon((e) => { e.inicioFresco = true; }), "disenador").texto, /Reanudar/);
});

test("con la semana terminada, los agentes del plan cuentan hasta el lunes; los demás no", () => {
  const e = estadoCon((e) => { for (const t of e.trabajos) t.estado = "aprobado"; });
  assert.equal(de(e, "disenador").hasta, "2026-12-07T12:00:00.000Z");
  assert.equal(de(e, "orquestador").hasta, "2026-12-07T12:00:00.000Z");
  assert.equal(de(e, "tendencias").hasta, null);
  assert.match(de(e, "tendencias").texto, /Sin trabajo programado/);
});

test("trabajando, esperando aprobación y reintento tienen su propio motivo", () => {
  const e = estadoInicial("2026-11-30");
  const pieza = e.trabajos.find((t) => t.tipo === "pieza_anuncio");
  pieza.estado = "trabajando";
  calcularTurnos(sincronizarAgentes(e), { ahora, reintentos: { [pieza.id]: "2026-12-04T16:00:00.000Z" } });
  assert.equal(de(e, "disenador").hasta, "2026-12-04T16:00:00.000Z");
  assert.match(de(e, "disenador").texto, /Reintenta/);
  const r = estadoCon(() => {});
  assert.match(de(r, "crecimiento").texto, /Trabajando ahora/);
  const ap = estadoCon((e) => { for (const t of e.trabajos) if (t.agente === "redactor") t.estado = "esperando_aprobacion"; });
  assert.match(de(ap, "redactor").texto, /aprobación/);
});
