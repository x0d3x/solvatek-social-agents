import { test } from "node:test";
import assert from "node:assert/strict";
import { crearPlanSemanal, avanzarCola, revisarTema } from "../src/cola.js";
import { almacenMemoria, _vaciarMemoria } from "../src/almacen.js";
import worker from "../src/index.js";

// Aplica los cambios como lo haría el almacén.
function aplicar(trabajos, cambios) {
  for (const c of cambios) Object.assign(trabajos.find((t) => t.id === c.id), c);
  return trabajos;
}
const porTipo = (trabajos, tipo) => trabajos.filter((t) => t.tipo === tipo);

test("lo orgánico ya hecho pasa solo al Publicador; nada queda en trabajando", () => {
  const trabajos = aplicar(crearPlanSemanal("2026-12-07"), []);
  aplicar(trabajos, avanzarCola(trabajos));
  for (const tipo of ["pieza_imagen", "copy", "keyword", "revision"])
    assert.ok(porTipo(trabajos, tipo).every((t) => t.estado === "aprobado"), tipo);
  assert.equal(trabajos.some((t) => t.estado === "trabajando"), false);
  // Regla B.1: el post orgánico no espera tu aprobación; el Publicador lo inspecciona.
  assert.ok(porTipo(trabajos, "publicacion").every((t) => t.estado === "aprobado"));
  // El QA del Guardián deja el resultado de sus chequeos.
  assert.match(porTipo(trabajos, "revision")[0].detalle, /✓ sin marcas de contenido generado/);
});

test("lo que no tiene fuente de datos queda bloqueado con su motivo, no trabajando", () => {
  const trabajos = crearPlanSemanal("2026-12-07");
  aplicar(trabajos, avanzarCola(trabajos));
  for (const tipo of ["recoleccion_prospectos", "analisis_prospectos", "informe_semanal", "informe_ads"]) {
    const t = porTipo(trabajos, tipo)[0];
    assert.equal(t.estado, "bloqueado", tipo);
    assert.match(t.motivoRechazo, /^Bloqueado: /);
  }
  assert.match(porTipo(trabajos, "recoleccion_prospectos")[0].motivoRechazo, /Google Maps/);
  // Crecimiento recolecta y el Prospector analiza lo recolectado.
  assert.equal(porTipo(trabajos, "recoleccion_prospectos")[0].agente, "crecimiento");
  assert.equal(porTipo(trabajos, "analisis_prospectos")[0].agente, "prospector");
});

test("solo el anuncio espera tu aprobación: sus piezas y luego la campaña", () => {
  const trabajos = crearPlanSemanal("2026-12-07");
  for (let i = 0; i < 3; i++) aplicar(trabajos, avanzarCola(trabajos, [], { generadorImagen: true }));
  const pieza = porTipo(trabajos, "pieza_anuncio")[0];
  pieza.imagen = "media/" + pieza.id;
  for (let i = 0; i < 3; i++) aplicar(trabajos, avanzarCola(trabajos, [], { generadorImagen: true }));
  const tema = pieza.tema;
  const delAnuncio = trabajos.filter((t) => t.tema === tema && t.tipo !== "campana");
  assert.ok(delAnuncio.filter((t) => t.tipo !== "encargo_anuncio").every((t) => t.estado === "esperando_aprobacion"), JSON.stringify(delAnuncio.map((t) => [t.tipo, t.estado])));
  const campana = trabajos.find((t) => t.tema === tema && t.tipo === "campana");
  assert.equal(campana.estado, "en_cola");
  for (const t of delAnuncio) t.estado = "aprobado";
  aplicar(trabajos, avanzarCola(trabajos, [], { generadorImagen: true }));
  assert.equal(campana.estado, "esperando_aprobacion");
});

test("si el post ya fue rechazado, sus piezas pendientes se cierran como rechazadas", () => {
  const trabajos = crearPlanSemanal("2026-12-07");
  const post = trabajos.find((t) => t.tipo === "publicacion");
  post.estado = "rechazado";
  post.motivoRechazo = "titular débil";
  aplicar(trabajos, avanzarCola(trabajos));
  const piezas = trabajos.filter((t) => t.tema === post.tema && t.tipo !== "publicacion");
  assert.ok(piezas.every((t) => t.estado === "rechazado"));
  assert.match(piezas[0].motivoRechazo, /titular débil/);
});

test("el Guardián bloquea una pieza con marcas de contenido generado", () => {
  const trabajos = crearPlanSemanal("2026-12-07");
  trabajos.find((t) => t.tipo === "copy").detalle = "Post hecho con IA para tu pyme";
  aplicar(trabajos, avanzarCola(trabajos));
  const rev = porTipo(trabajos, "revision")[0];
  assert.equal(rev.estado, "bloqueado");
  assert.match(rev.motivoRechazo, /marcas de contenido generado/);
  // "media" o "Google" no se confunden con "IA".
  assert.equal(revisarTema([{ tipo: "pieza_imagen", imagen: "x", detalle: "Redes y media" }, { tipo: "copy", detalle: "Aparece en Google", hashtags: [] }]).ok, true);
});

test("avanzar es idempotente: una segunda pasada no cambia nada", () => {
  const trabajos = crearPlanSemanal("2026-12-07");
  aplicar(trabajos, avanzarCola(trabajos));
  assert.deepEqual(avanzarCola(trabajos), []);
});

test("la API avanza la cola al pedir el estado, pero no en pausa", async () => {
  _vaciarMemoria();
  const kv = new Map([["pausado", "1"]]);
  const env = { CONTROL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } };
  let e = await (await worker.fetch(new Request("http://local/api/estado"), env)).json();
  assert.ok(e.trabajos.some((t) => t.estado === "trabajando"), "en pausa no avanza");
  kv.set("pausado", "0");
  e = await (await worker.fetch(new Request("http://local/api/estado"), env)).json();
  assert.equal(e.trabajos.some((t) => t.estado === "trabajando"), false);
  // Sin generador de imágenes, solo los temas con imagen propia llegan a aprobación.
  assert.ok(e.trabajos.some((t) => t.estado === "esperando_aprobacion"));
  assert.ok(e.trabajos.some((t) => t.tipo === "pieza_imagen" && !t.imagen && t.estado === "bloqueado"), "sin generador la pieza sin imagen queda bloqueada con el motivo");
  // El almacén solo cambia si el estado no fue tocado por otro.
  const t = (await almacenMemoria.listarTrabajos(e.semana))[0];
  await almacenMemoria.actualizarEstados([{ ...t, estado: "bloqueado", desde: "trabajando" }]);
  assert.equal((await almacenMemoria.listarTrabajos(e.semana))[0].estado, t.estado);
});
