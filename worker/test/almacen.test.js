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
  // Regla B.1: solo lo del anuncio espera tu aprobación; lo orgánico pasa solo.
  assert.ok(pendientes.length >= 1);
  assert.ok(pendientes.every((t) => t.tema.startsWith("Anuncio")), JSON.stringify(pendientes.map((t) => t.tema)));
  const id = pendientes[0].id;
  assert.equal((await api("/api/aprobar", { id })).status, 200);
  const { datos: despues } = await api("/api/aprobaciones");
  assert.equal(despues.length, pendientes.length - 1);
  assert.equal(despues.some((t) => t.id === id), false);
  // Aprobar dos veces el mismo trabajo se rechaza.
  assert.equal((await api("/api/aprobar", { id })).status, 400);
  assert.ok(estado.agentes.length === 21);
});

test("API: reiniciar deja la cola vacía y reanudar siembra el plan de nuevo", async () => {
  await api("/api/aprobaciones");
  await api("/api/reiniciar", {});
  assert.equal((await api("/api/trabajos")).datos.length, 0);
  await api("/api/pausa", { pausar: false });
  assert.ok((await api("/api/trabajos")).datos.length > 0);
});

test("API: borrar trabajos de la cola, validar ids y no resembrar el plan", async () => {
  await api("/api/reiniciar", {});
  await api("/api/pausa", { pausar: false });
  const { datos: antes } = await api("/api/trabajos");
  assert.equal((await api("/api/trabajos/borrar", { ids: [] })).status, 400);
  assert.equal((await api("/api/trabajos/borrar", { ids: [42] })).status, 400);
  assert.equal((await api("/api/trabajos/borrar", { ids: ["no-existe"] })).status, 404);
  const r = await api("/api/trabajos/borrar", { ids: [antes[0].id, "no-existe"] });
  assert.equal(r.status, 200);
  assert.equal(r.datos.borrados, 1);
  assert.equal((await api("/api/trabajos")).datos.length, antes.length - 1);
  // Borrar todo: la siguiente carga no vuelve a sembrar el plan de la semana.
  const resto = (await api("/api/trabajos")).datos.map((t) => t.id);
  assert.equal((await api("/api/trabajos/borrar", { ids: resto })).status, 200);
  assert.equal((await api("/api/trabajos")).datos.length, 0);
  assert.equal((await api("/api/estado")).datos.trabajos.length, 0);
});

test("API: analíticas muestra trabajos por agente, aprobaciones, publicaciones y captación", async () => {
  await api("/api/reiniciar", {});
  await api("/api/pausa", { pausar: false });
  // La pieza del anuncio queda generada y espera tu aprobación junto al texto.
  const pieza = (await api("/api/trabajos")).datos.find((t) => t.tipo === "pieza_anuncio");
  await almacenMemoria.guardarTrabajos([{ ...pieza, estado: "esperando_aprobacion", imagen: "media/" + pieza.id, motivoRechazo: undefined }], { reemplazar: true });
  const { datos: pendientes } = await api("/api/aprobaciones");
  assert.ok(pendientes.length >= 2);
  await api("/api/aprobar", { id: pendientes[0].id });
  await api("/api/rechazar", { id: pendientes[1].id, motivo: "no me gusta" });
  const { status, datos } = await api("/api/analiticas");
  assert.equal(status, 200);
  assert.equal(datos.porAgente.length, 21);
  const total = datos.porAgente.reduce((s, a) => s + a.total, 0);
  assert.equal(total, (await api("/api/trabajos")).datos.length);
  assert.equal(datos.aprobaciones.length, 2);
  assert.equal(datos.aprobaciones[0].decision, "rechazado"); // lo más reciente primero
  assert.equal(datos.aprobaciones[0].motivo, "no me gusta");
  assert.ok(datos.aprobaciones[0].fecha);
  assert.equal(datos.captacion.busquedaActiva, false);
  assert.equal(datos.captacion.trabajos.length, 2);
  assert.ok(Array.isArray(datos.publicaciones));
});
