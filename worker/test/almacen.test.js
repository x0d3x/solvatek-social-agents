import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { almacenMemoria, _vaciarMemoria } from "../src/almacen.js";
import { crearPlanSemanal, inicioSemana } from "../src/cola.js";
import worker from "../src/index.js";

beforeEach(() => _vaciarMemoria());

test("inicioSemana devuelve el lunes según la hora de Santiago", () => {
  assert.equal(inicioSemana(new Date("2026-12-03T15:00:00Z")), "2026-11-30"); // jueves
  assert.equal(inicioSemana(new Date("2026-12-07T15:00:00Z")), "2026-12-07"); // lunes
  // Domingo 23:00 en Santiago ya es lunes 02:00 UTC: sigue siendo la semana anterior.
  assert.equal(inicioSemana(new Date("2026-12-14T02:00:00Z")), "2026-12-07");
});

test("los ids del plan no chocan entre semanas", () => {
  const a = crearPlanSemanal("2026-11-30").map((t) => t.id);
  const b = crearPlanSemanal("2026-12-07").map((t) => t.id);
  assert.equal(new Set(a).size, a.length);
  assert.equal(a.filter((id) => b.includes(id)).length, 0);
});

// Plan con un post ya listo para decidir (como queda tras aprobar sus piezas).
function planConPostListo() {
  const plan = crearPlanSemanal("2026-12-07");
  const pub = plan.find((t) => t.tipo === "publicacion");
  pub.estado = "esperando_aprobacion";
  return { plan, pub };
}

test("sembrar el plan dos veces no duplica ni pisa trabajos", async () => {
  const { plan, pub } = planConPostListo();
  await almacenMemoria.guardarTrabajos(plan);
  await almacenMemoria.decidir({ ...pub, estado: "publicado" });
  await almacenMemoria.guardarTrabajos(crearPlanSemanal("2026-12-07"));
  const lista = await almacenMemoria.listarTrabajos("2026-12-07");
  assert.equal(lista.length, plan.length);
  assert.equal(lista.find((t) => t.id === pub.id).estado, "publicado");
});

test("decidir rechaza duplicados y trabajos ya decididos", async () => {
  const { plan, pub } = planConPostListo();
  await almacenMemoria.guardarTrabajos(plan);
  assert.equal((await almacenMemoria.decidir({ ...pub, estado: "publicado" })).ok, true);
  const otraVez = await almacenMemoria.decidir({ ...pub, estado: "publicado" });
  assert.equal(otraVez.ok, false);
  const clon = { ...pub, id: "clon", estado: "esperando_aprobacion" };
  await almacenMemoria.guardarTrabajos([clon]);
  const dup = await almacenMemoria.decidir({ ...clon, estado: "publicado" });
  assert.match(dup.error, /duplicado/);
});

// Flujo de la API completo contra el almacén en memoria (sin KV ni D1).
async function api(ruta, cuerpo) {
  const init = cuerpo === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) };
  const r = await worker.fetch(new Request("http://local" + ruta, init), {});
  return { status: r.status, datos: await r.json() };
}

test("API: una aprobación queda guardada y se ve en la siguiente petición", async () => {
  const { datos: estado } = await api("/api/estado");
  const { datos: pendientes } = await api("/api/aprobaciones");
  // Las 12 piezas ya hechas (4 por tema) esperan tu aprobación.
  assert.equal(pendientes.length, 12);
  const id = pendientes[0].id;
  assert.equal((await api("/api/aprobar", { id })).status, 200);
  const { datos: despues } = await api("/api/aprobaciones");
  assert.equal(despues.length, 11);
  assert.equal(despues.some((t) => t.id === id), false);
  // Aprobar dos veces el mismo trabajo se rechaza.
  assert.equal((await api("/api/aprobar", { id })).status, 400);
  assert.ok(estado.agentes.length === 12);
});

test("API: reiniciar deja la cola vacía y reanudar siembra el plan de nuevo", async () => {
  await api("/api/aprobaciones");
  await api("/api/reiniciar", {});
  assert.equal((await api("/api/trabajos")).datos.length, 0);
  await api("/api/pausa", { pausar: false });
  assert.ok((await api("/api/trabajos")).datos.length > 0);
});
