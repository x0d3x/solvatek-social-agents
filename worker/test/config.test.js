import { test } from "node:test";
import assert from "node:assert/strict";
import { CONFIG_RECOMENDADA, validarConfig, puedePublicar } from "../src/config.js";
import worker from "../src/index.js";

function kvFalso(inicial = {}) {
  const m = new Map(Object.entries(inicial));
  return { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => void m.set(k, v), delete: async (k) => void m.delete(k), m };
}
const post = (ruta, cuerpo) => new Request("http://local" + ruta, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });

test("sin configuración guardada se usan los valores recomendados", () => {
  const r = validarConfig({});
  assert.equal(r.ok, true);
  assert.deepEqual(r.config, CONFIG_RECOMENDADA);
  assert.deepEqual(r.avisos, []);
});

test("valores fuera de los topes seguros se rechazan", () => {
  const r = validarConfig({ publicacion: { maxPostsDia: 30, minHorasEntrePosts: 0 }, interaccion: { maxSeguirDia: 500 } });
  assert.equal(r.ok, false);
  assert.equal(r.errores.length, 3);
});

test("subir sobre lo recomendado se permite pero avisa", () => {
  const r = validarConfig({ publicacion: { maxPostsDia: 3 } });
  assert.equal(r.ok, true);
  assert.equal(r.config.publicacion.maxPostsDia, 3);
  assert.match(r.avisos.join(" "), /maxPostsDia/);
});

test("horario y coherencia entre campos", () => {
  assert.equal(validarConfig({ publicacion: { horaInicio: "21:00", horaFin: "09:00" } }).ok, false);
  assert.equal(validarConfig({ publicacion: { dias: [] } }).ok, false);
  assert.equal(validarConfig({ interaccion: { maxSeguirHora: 15, maxSeguirDia: 10 } }).ok, false);
});

// 2026-12-02 es miércoles; Santiago está en UTC-3 en diciembre.
const enSantiago = (fechaHora) => new Date(fechaHora + "-03:00");

test("puedePublicar respeta horario, separación, tope diario y días", () => {
  const c = CONFIG_RECOMENDADA;
  assert.equal(puedePublicar(c, [], enSantiago("2026-12-02T10:00")).ok, true);
  assert.equal(puedePublicar(c, [], enSantiago("2026-12-02T07:30")).ok, false);
  assert.equal(puedePublicar(c, [], enSantiago("2026-12-02T22:00")).ok, false);
  assert.match(puedePublicar(c, [enSantiago("2026-12-02T09:30")], enSantiago("2026-12-02T12:00")).motivo, /faltan/);
  assert.equal(puedePublicar(c, [enSantiago("2026-12-02T09:30")], enSantiago("2026-12-02T13:31")).ok, true);
  assert.match(puedePublicar(c, [enSantiago("2026-12-02T09:00"), enSantiago("2026-12-02T13:00")], enSantiago("2026-12-02T20:00")).motivo, /hoy/);
  assert.match(puedePublicar(c, [], enSantiago("2026-12-06T12:00")).motivo, /día/); // domingo
});

test("la API guarda en KV, valida y restaura los recomendados", async () => {
  const kv = kvFalso();
  const env = { CONTROL: kv };
  const malo = await worker.fetch(post("/api/config", { config: { publicacion: { maxPostsDia: 50 } } }), env);
  assert.equal(malo.status, 400);
  assert.equal(kv.m.has("config"), false);

  const bueno = await worker.fetch(post("/api/config", { config: { publicacion: { maxPostsDia: 1, minHorasEntrePosts: 6 } } }), env);
  assert.equal(bueno.status, 200);
  assert.equal(JSON.parse(kv.m.get("config")).publicacion.maxPostsDia, 1);
  const estado = await (await worker.fetch(new Request("http://local/api/estado"), env)).json();
  assert.equal(estado.config.publicacion.minHorasEntrePosts, 6);

  await worker.fetch(post("/api/config", { accion: "restaurar" }), env);
  assert.equal(kv.m.has("config"), false);
  const ref = await (await worker.fetch(new Request("http://local/api/config"), env)).json();
  assert.deepEqual(ref.config, CONFIG_RECOMENDADA);
});
