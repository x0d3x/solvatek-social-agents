import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker, { orquestarSemana } from "../src/index.js";
import { _vaciarMemoria, almacenMemoria } from "../src/almacen.js";
import { inicioSemana } from "../src/cola.js";

function kvFalso(inicial = {}) {
  const m = new Map(Object.entries(inicial));
  return { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => void m.set(k, v), delete: async (k) => void m.delete(k) };
}

beforeEach(() => _vaciarMemoria());

test("el lunes siembra el plan de la semana una sola vez", async () => {
  const r1 = await orquestarSemana({ CONTROL: kvFalso() });
  assert.equal(r1.sembrado, true);
  assert.equal(r1.semana, inicioSemana());
  const r2 = await orquestarSemana({ CONTROL: kvFalso() });
  assert.equal(r2.sembrado, false);
  assert.equal(r2.trabajos, r1.trabajos);
});

test("con el sistema en pausa no crea nada", async () => {
  const r = await orquestarSemana({ CONTROL: kvFalso({ pausado: "1" }) });
  assert.equal(r.sembrado, false);
  assert.match(r.motivo, /pausa/);
  assert.equal((await almacenMemoria.listarTrabajos(inicioSemana())).length, 0);
});

test("con inicio fresco pendiente no crea nada", async () => {
  const r = await orquestarSemana({ CONTROL: kvFalso({ inicio_fresco: "1" }) });
  assert.equal(r.sembrado, false);
});

test("el Worker exporta scheduled y espera a que termine", async () => {
  const promesas = [];
  await worker.scheduled({ cron: "0 12 * * 1" }, { CONTROL: kvFalso() }, { waitUntil: (p) => promesas.push(p) });
  await Promise.all(promesas);
  assert.ok((await almacenMemoria.listarTrabajos(inicioSemana())).length > 0);
});
