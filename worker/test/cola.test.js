import { test } from "node:test";
import assert from "node:assert/strict";
import { AGENTES, crearPlanSemanal, estadoInicial, sincronizarAgentes, aprobar, rechazar, hashContenido, analizarAds, simularAds } from "../src/cola.js";

test("hay 22 agentes con zonas: Vigía, Historias, Casos de éxito, y Correo y WhatsApp deshabilitados; Licitaciones no", () => {
  assert.equal(AGENTES.length, 22);
  assert.equal(AGENTES.some((a) => a.id === "licitaciones"), false);
  for (const id of ["vigia", "historias", "tendencias", "carruseles", "enriquecedor", "interaccion", "reputacion", "casos-de-exito"]) assert.ok(AGENTES.some((a) => a.id === id), id);
  assert.deepEqual(AGENTES.filter((a) => a.deshabilitado).map((a) => a.id), ["correo", "whatsapp"]);
  const e = sincronizarAgentes(estadoInicial("2026-12-07"));
  for (const id of ["correo", "whatsapp"]) assert.equal(e.agentes.find((a) => a.id === id).estado, "deshabilitado");
  assert.equal(e.conectores.some((c) => c.id === "calendar"), false, "Google Calendar quedó excluido (regla B.10)");
  assert.ok(AGENTES.every((a) => a.id && a.nombre && a.zona));
});

test("el plan semanal crea 3 publicaciones que esperan a que apruebes sus piezas", () => {
  const trabajos = crearPlanSemanal("2026-12-07");
  const pubs = trabajos.filter((t) => t.tipo === "publicacion");
  assert.equal(pubs.length, 3);
  assert.ok(pubs.every((t) => t.estado === "en_cola"));
});

// Deja una publicación lista para decidir (como queda tras aprobar sus piezas).
const listaParaDecidir = (estado) => {
  const pub = estado.trabajos.find((t) => t.tipo === "publicacion");
  pub.estado = "esperando_aprobacion";
  return pub;
};

test("aprobar una publicación la deja en la cola del Publicador y bloquea el duplicado", () => {
  const estado = estadoInicial("2026-12-07");
  const pub = listaParaDecidir(estado);
  const r1 = aprobar(estado, pub.id);
  assert.equal(r1.ok, true);
  assert.equal(pub.estado, "aprobado");
  // Una publicación con el hash de otra ya publicada no puede salir dos veces.
  estado.publicados.push(pub.hash);
  const clon = { ...pub, id: "tX", estado: "esperando_aprobacion" };
  estado.trabajos.push(clon);
  const r2 = aprobar(estado, "tX");
  assert.equal(r2.ok, false);
  assert.match(r2.error, /duplicado/);
});

test("rechazar exige estado esperando_aprobacion y guarda el motivo", () => {
  const estado = estadoInicial("2026-12-07");
  const pub = listaParaDecidir(estado);
  const r = rechazar(estado, pub.id, "titular débil");
  assert.equal(r.ok, true);
  assert.equal(pub.estado, "rechazado");
  assert.equal(pub.motivoRechazo, "titular débil");
  const enCola = estado.trabajos.find((t) => t.estado === "en_cola");
  assert.equal(rechazar(estado, enCola.id).ok, false);
});

test("el estado de los agentes se deriva de la cola", () => {
  const base = estadoInicial("2026-12-07");
  listaParaDecidir(base);
  const estado = sincronizarAgentes(base);
  const pub = estado.agentes.find((a) => a.id === "publicador");
  assert.equal(pub.estado, "esperando_aprobacion");
  const dis = estado.agentes.find((a) => a.id === "disenador");
  assert.equal(dis.estado, "trabajando");
});

test("hashContenido es estable", () => {
  assert.equal(hashContenido("hola"), hashContenido("hola"));
  assert.notEqual(hashContenido("hola"), hashContenido("chao"));
});

test("analista de Ads: CPL, CPA, ROAS y semáforo", () => {
  // Gasto 100.000, 20 leads, 4 ventas de 500.000, cierre 20% -> CPL máx 100.000
  const r = analizarAds({ gasto: 100000, leads: 20, ventas: 4, ticketPromedio: 500000, tasaCierre: 0.2 });
  assert.equal(r.cpl, 5000);
  assert.equal(r.cpa, 25000);
  assert.equal(r.roas, 20);
  assert.equal(r.cplMaximo, 100000);
  assert.equal(r.semaforo, "escalar");
  const malo = analizarAds({ gasto: 100000, leads: 1, ventas: 0, ticketPromedio: 500000, tasaCierre: 0.2 });
  assert.equal(malo.semaforo, "pausar");
});

test("simulación de Ads estima leads y ventas", () => {
  const s = simularAds({ presupuesto: 100000, cplEstimado: 5000, tasaCierre: 0.2, ticketPromedio: 500000 });
  assert.deepEqual(s, { leads: 20, ventas: 4, ingresosEstimados: 2000000 });
});
