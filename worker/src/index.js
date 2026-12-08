// Worker de Solvatek Social Agents (Cloudflare).
// API del panel: estado, trabajos, aprobaciones y analítica de Ads.
// La cola de trabajos, las publicaciones y las aprobaciones viven en D1
// (almacen.js); la pausa, los conectores y las claves, en KV (CONTROL).
// La memoria del Worker solo arma la vista de cada petición.

import { trabajoDetenido, AGENTES, promptBaseAgente } from "./cola.js";
import { registrarLog, listarLog, exportarLog, borrarLog, ACCIONES_PANEL, SIN_LOG } from "./log.js";
import { archivarImagenes, ARCHIVO } from "./archivo.js";
import { estadoInicial, sincronizarAgentes, crearPlanSemanal, avanzarCola, aprobar, rechazar, analizarAds, simularAds, fijarPausa, fijarConector, TEMAS_SEMANALES, temasDeLaSemana, hashContenido, inicioSemana, temaAnuncio, PREFIJO_ANUNCIO, calcularTurnos } from "./cola.js";
import { crearAlmacen } from "./almacen.js";
import { CONFIG_RECOMENDADA, LIMITES, validarConfig } from "./config.js";
import { registrarError, listarErrores, borrarErrores } from "./errores.js";
import { META, PALETA_MARCA, registroVacio, procesarColaPublicacion, promptPiezaMarca, promptPiezaPro, partesFechaSantiago, publicarHistoriaEnMeta } from "./publicacion.js";
import { redactarConGemini, elegirModeloTexto } from "./redaccion.js";
import { temaDeHistoria, PREFIJO_HISTORIA } from "./cola.js";
import { puedePublicar, proximoTurno } from "./config.js";
import { leerCuenta, evaluarRiesgo, yaPublicadoEnCuenta, postRepetido } from "./vigia.js";
import { construirCaption, veredictoPublicador } from "./publicacion.js";
import { revisarTema, revisarAnuncio, revisarHistoria, CADENA_HISTORIA } from "./cola.js";
import { simularRespuestas, comentariosAlAzar } from "./simulador.js";
import { detectarFormato, convertirAJpeg, deBase64, aBase64, FORMATO_META, NOMBRE_FORMATO } from "./formato-imagen.js";
import { buscarProspectos, fijarEstadoProspecto, seguimientosPendientes, fusionarProspectos } from "./prospector.js";
import { esLinkDePost, registrarEnHistorial, actualizarHistorial, resumenRendimiento, temasGanadores, leerMetricasDePublicaciones, leerSeguidores, leerMediaPropios, leerCompetencia, armarInformeSemanal } from "./metricas.js";
import { procesarComentarios, TOPE_COMENTARIOS_DIA, maxRepeticiones } from "./interaccion.js";
import { REDES, ESTADOS_SEGUIDOR, MAX_SEGUIDORES, leerCuentas, agregarSeguidores, seguidosRecientes, claveSeguidor } from "./seguidores.js";
import { clasificarOrigen, registroVisitasVacio, registrarVisita, validarContacto } from "./web.js";

// URL pública del panel: Meta descarga desde aquí las imágenes que publica.
const URL_POR_DEFECTO = "https://solvatek-social-agents.cferrerbickell.workers.dev";
const urlPublica = (env) => String((env && env.URL_PUBLICA) || URL_POR_DEFECTO).replace(/\/$/, "");
// Cuentas que mira el radar de competencia (Tendencias) los lunes.

// Lo que ya está hecho pasa a aprobación (o queda bloqueado con su motivo):
// ningún trabajo se queda estancado en "trabajando". No corre en pausa.
async function avanzarYGuardar(almacen, semana, env) {
  const trabajos = await almacen.listarTrabajos(semana);
  const cambios = avanzarCola(trabajos, await almacen.hashesPublicados(), {
    generadorImagen: await generadorListo(env),
    fuentes: { mapas: !!(await claveConector(env, "google-maps")), meta: !!(await tokenMeta(env)) },
    pausados: await agentesPausados(env),
  });
  if (cambios.length) await almacen.actualizarEstados(cambios);
  return cambios.length;
}

// Agentes en pausa uno por uno (KV "agentes_pausados"; sin KV, en memoria).
async function agentesPausados(env) {
  if (env && env.CONTROL) {
    const txt = await env.CONTROL.get("agentes_pausados");
    try { return txt ? JSON.parse(txt) : []; } catch { return []; }
  }
  return getEstado(env).agentesPausados || [];
}
const agentePausado = async (env, id) => (await agentesPausados(env)).includes(id);

// API de un conector pegada en Conectores (KV) y sin desconectar. Todas
// las APIs se pegan desde el panel: ningún conector usa secretos del Worker.
async function claveConector(env, id) {
  if (!(env && env.CONTROL)) return id === "gemini" ? (env && env.GEMINI_LOCAL) || null : null;
  const clave = await env.CONTROL.get("clave:" + id);
  if (!clave) return null;
  const d = await env.CONTROL.get("desconectados");
  return (d ? JSON.parse(d) : []).includes(id) ? null : clave;
}
async function geminiListo(env) {
  return !!(await claveConector(env, "gemini"));
}
// Token de la Página de Meta (sirve para Instagram y Facebook).
async function tokenMeta(env) {
  return (await claveConector(env, "instagram")) || (await claveConector(env, "facebook"));
}
// Hay con qué generar imágenes: Gemini (principal) o FLUX de Cloudflare (respaldo).
async function generadorListo(env) {
  return (await geminiListo(env)) || !!(env && env.AI);
}

// Motores de imagen: primero Gemini con la API de Conectores (motor
// principal, por decisión de Carlos) y, si falla o no hay API, FLUX.1
// schnell de Cloudflare como respaldo.
// `aspecto`: 4:5 para posts y anuncios, 9:16 para historias.
// `calidad: "pro"` (posts y anuncios): primero el modelo Pro de imagen de
// la cuenta; si no responde, el modelo de siempre y después FLUX.
export async function generarConMotores(env, prompt, { aspecto = "4:5", calidad = "normal" } = {}) {
  const fallas = [];
  const clave = await claveConector(env, "gemini");
  if (clave) {
    for (const c of calidad === "pro" ? ["pro", "normal"] : ["normal"]) {
      try {
        const r = await generarImagenPrueba(clave, prompt, { aspecto, calidad: c });
        if (r.ok) return { ...r, motor: "Gemini · " + r.modelo, ...(fallas.length ? { fallas } : {}) };
        fallas.push(r.error);
        if (c === "pro" && r.modelo && !/pro/i.test(r.modelo)) break; // la cuenta no tiene Pro: ya se probó el de siempre
      } catch (err) {
        fallas.push("Sin respuesta de Gemini: " + String((err && err.message) || err));
      }
    }
  } else fallas.push("Gemini no tiene API en Conectores");
  if (env && env.AI) {
    try {
      const res = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", { prompt: prompt.slice(0, 2000), steps: 8 });
      if (res && res.image) return { ok: true, motor: "Cloudflare · FLUX.1 schnell (respaldo)", mime: "image/jpeg", imagen: res.image, fallas };
      fallas.push("FLUX de Cloudflare no devolvió imagen");
    } catch (err) {
      fallas.push("FLUX de Cloudflare falló: " + String((err && err.message) || err).slice(0, 160));
    }
  }
  return { ok: false, error: fallas.join(" · ") };
}

// --- Piezas que genera el Diseñador ---
// Piezas de anuncio (encargo de Publicidad) y de posts cuyo tema no tiene
// imagen propia. Se guardan en KV ("imagen:<id>", 30 días) y se sirven
// públicas en /media/<id>, porque Meta las descarga para publicarlas. Un
// intento por pieza a la vez y, si falla, se reintenta en una hora.
const DIAS_IMAGEN = 30;
const imagenesLocal = new Map();
const bloqueosLocal = new Map();
async function bloqueo(env, clave, segundos) {
  if (env && env.CONTROL) {
    if (await env.CONTROL.get(clave)) return false;
    await env.CONTROL.put(clave, "1", { expirationTtl: Math.max(60, segundos) });
    return true;
  }
  if ((bloqueosLocal.get(clave) || 0) > Date.now()) return false;
  bloqueosLocal.set(clave, Date.now() + segundos * 1000);
  return true;
}
async function soltar(env, clave) {
  if (env && env.CONTROL) await env.CONTROL.delete(clave);
  else bloqueosLocal.delete(clave);
}
// Hora del próximo reintento de una pieza (para el timer del agente).
const reintentosLocal = {};
async function marcarReintento(env, id, segundos) {
  const cuando = segundos ? new Date(Date.now() + segundos * 1000).toISOString() : null;
  if (env && env.CONTROL) {
    if (cuando) await env.CONTROL.put("reintento:" + id, cuando, { expirationTtl: Math.max(60, segundos) });
    else await env.CONTROL.delete("reintento:" + id);
  } else if (cuando) reintentosLocal[id] = cuando;
  else delete reintentosLocal[id];
}
async function leerReintentos(env, trabajos) {
  const r = {};
  for (const t of trabajos.filter((x) => x.estado === "trabajando")) {
    const v = env && env.CONTROL ? await env.CONTROL.get("reintento:" + t.id) : reintentosLocal[t.id];
    if (v) r[t.id] = v;
  }
  return r;
}
async function claveGemini(env) {
  if (env && env.CONTROL) return env.CONTROL.get("clave:gemini");
  return (env && env.GEMINI_LOCAL) || null;
}

export function promptAnuncio(trabajo, instrucciones = "") {
  const tema = TEMAS_SEMANALES.find((t) => PREFIJO_ANUNCIO + t.tema === trabajo.tema) || temaAnuncio(trabajo.semana);
  // El anuncio debe detener el scroll: un solo foco visual grande, con el
  // titular y la bajada dentro de la imagen.
  return [
    promptPiezaPro({ titular: trabajo.detalle || tema.anuncio.titular, tema: tema.tema, eje: tema.eje, escena: tema.anuncio.escena, formato: "anuncio" }),
    instrucciones ? "BRAND NOTES FROM THE OWNER (follow them): " + instrucciones : "",
  ].filter(Boolean).join("\n\n");
}

// Pieza de una historia: vertical 9:16 con la frase dentro (encargo de Historias).
export function promptHistoria(trabajo, instrucciones = "") {
  const tema = temaDeHistoria(trabajo.tema) || {};
  return promptPiezaMarca({ titular: trabajo.detalle, tema: tema.tema, eje: tema.eje, escena: tema.anuncio && tema.anuncio.escena, formato: "historia" }) + (instrucciones ? " Brand notes: " + instrucciones : "");
}

// Pieza de un post: lleva el titular dentro de la imagen (estilo de los
// posts publicados de la marca) y las instrucciones que dejaste.
export function promptPost(trabajo, instrucciones = "") {
  const tema = TEMAS_SEMANALES.find((t) => t.tema === trabajo.tema) || {};
  return promptPiezaPro({ titular: trabajo.detalle, tema: trabajo.tema, eje: tema.eje, escena: tema.escena || (tema.anuncio && tema.anuncio.escena) }) + (instrucciones ? "\n\nBRAND NOTES FROM THE OWNER (follow them): " + instrucciones : "");
}

async function guardarImagen(env, id, r, dias = DIAS_IMAGEN) {
  const guardada = JSON.stringify({ mime: r.mime, data: r.imagen });
  if (env && env.CONTROL) await env.CONTROL.put("imagen:" + id, guardada, { expirationTtl: dias * 86400 });
  else imagenesLocal.set(id, guardada);
}

// --- Revisión antes del diseño (pedido de Carlos, 2026-12-08) ---
// Antes de que el Diseñador haga la pieza de un post, el Guardián revisa que
// el post no exista ya: ni su titular (va dentro de la imagen) ni el texto
// del Redactor. Si existe, se quita esa versión (texto y, si la había, la
// imagen) y el Redactor escribe una nueva; recién entonces se diseña.
// Sin Redactor disponible (sin Gemini o en pausa) la pieza queda bloqueada y
// no se diseña: se reintenta en cada ronda.
export const ESPERA_REVISION = "Revisión antes del diseño: el post ya existe y falta el Redactor (Gemini) para escribir uno nuevo";
export async function textosExistentes(env) {
  const cuenta = await leerKV(env, "vigia:captions", null);
  const historial = await leerKV(env, "metricas:historial", []);
  const temasPub = new Set(await temasYaPublicados(env));
  const originales = TEMAS_SEMANALES.filter((t) => temasPub.has(t.tema));
  return {
    posts: (cuenta && cuenta.posts) || [],
    titulares: [...historial.map((x) => x.titular), ...originales.map((t) => t.titular)].filter(Boolean),
    copys: [...historial.map((x) => x.copy), ...originales.map((t) => t.copy)].filter(Boolean),
    hashes: await crearAlmacen(env).hashesPublicados(),
  };
}
// Datos de un post de la cola: su pieza, su copy y su publicación.
function grupoPost(trabajos, tema) {
  const g = trabajos.filter((t) => t.tema === tema);
  return { g, pieza: g.find((t) => t.tipo === "pieza_imagen"), copy: g.find((t) => t.tipo === "copy"), post: g.find((t) => t.tipo === "publicacion") };
}
export async function revisarAntesDeDisenar(env, semana, { fetchFn = fetch, ignorarPausas = false } = {}) {
  const almacen = crearAlmacen(env);
  const pausados = ignorarPausas ? [] : await agentesPausados(env);
  const trabajos = await almacen.listarTrabajos(semana);
  // Imagen fija = foto real de un tema que nunca salió: no se revisa.
  const fija = (p) => p.imagen && !String(p.imagen).startsWith("media/");
  const porRevisar = trabajos.filter((p) => {
    if (p.tipo !== "pieza_imagen" || trabajoDetenido(p, pausados) || fija(p)) return false;
    const { post } = grupoPost(trabajos, p.tema);
    if (!post || ["publicado", "rechazado"].includes(post.estado)) return false;
    return p.estado === "trabajando" || p.estado === "en_cola" || (p.estado === "bloqueado" && p.motivoRechazo === ESPERA_REVISION) || !!p.imagen;
  });
  if (!porRevisar.length) return { revisados: 0, rehechos: 0, enEspera: 0 };
  const existentes = await textosExistentes(env);
  let rehechos = 0, enEspera = 0, modelos = null;
  for (const p of porRevisar) {
    const { g, pieza, copy, post } = grupoPost(trabajos, p.tema);
    const otros = trabajos.filter((t) => t.tipo === "pieza_imagen" && t.tema !== p.tema).map((t) => ({ titular: t.detalle, copy: (grupoPost(trabajos, t.tema).copy || {}).detalle }));
    const motivo = postRepetido({ titular: pieza.detalle, copy: copy && copy.detalle, hash: post.hash }, { ...existentes, otros });
    if (!motivo) {
      if (pieza.estado === "bloqueado") await almacen.actualizarEstados([{ ...pieza, estado: "trabajando", motivoRechazo: null, desde: "bloqueado" }]);
      continue;
    }
    const tema = TEMAS_SEMANALES.find((t) => t.tema === p.tema);
    const clave = await claveConector(env, "gemini");
    let nuevo = null;
    if (tema && clave && !pausados.includes("redactor")) {
      const evitar = [...existentes.titulares, ...existentes.copys, ...existentes.posts.map((m) => m.caption), pieza.detalle, copy && copy.detalle, ...otros.flatMap((o) => [o.titular, o.copy])].filter(Boolean);
      const instrucciones = await leerInstrucciones(env, "redactor");
      for (let i = 0; i < 2 && !nuevo; i++) {
        modelos = modelos || (await elegirModeloTexto(clave, { fetchFn }).catch(() => null));
        if (!modelos) break;
        const r = await redactarConGemini(clave, tema, { evitar, instrucciones, fetchFn, modelos }).catch((err) => ({ ok: false, error: String((err && err.message) || err) }));
        if (r.ok && !postRepetido({ titular: r.titular, copy: r.copy }, { ...existentes, otros })) nuevo = r;
        else if (r.ok) evitar.push(r.titular, r.copy);
        else await registrarError(env, { origen: "redactor", mensaje: `El Redactor no pudo reescribir «${p.tema}», que ya existía`, detalle: r.error });
      }
    }
    if (!nuevo) {
      enEspera++;
      if (pieza.estado !== "bloqueado" || pieza.motivoRechazo !== ESPERA_REVISION) {
        await almacen.reescribirTrabajos([{ ...pieza, estado: "bloqueado", motivoRechazo: ESPERA_REVISION }]);
        await registrarLog(env, { tipo: "cambio", origen: "guardian", accion: `«${p.tema}» no se diseña: ${motivo}. Falta el Redactor para escribir uno nuevo`, detalle: { trabajo: pieza.id } });
      }
      continue;
    }
    // Se quita la versión repetida: texto nuevo, imagen fuera y la cadena
    // vuelve a empezar desde el Diseñador.
    if (pieza.imagen) {
      if (env && env.CONTROL) { await env.CONTROL.delete("imagen:" + pieza.id); await env.CONTROL.delete("imagen:" + ID_JPEG + pieza.id); }
      else imagenesLocal.delete(pieza.id);
    }
    const hash = hashContenido(tema.tema + "|" + nuevo.copy);
    const reinicio = { estado: "en_cola", motivoRechazo: undefined, esperaIntervalo: undefined };
    const cambios = g.map((t) => {
      if (t.id === pieza.id) return { ...t, hash, detalle: nuevo.titular, imagen: null, estado: "trabajando", motivoRechazo: undefined };
      if (copy && t.id === copy.id) return { ...t, hash, detalle: nuevo.copy, hashtags: nuevo.hashtags, ...(t.estado === "aprobado" || t.estado === "bloqueado" ? reinicio : {}) };
      if (t.tipo === "revision" || t.tipo === "publicacion") return { ...t, hash, ...(t.estado === "en_cola" || t.estado === "trabajando" ? {} : reinicio) };
      return { ...t, hash };
    });
    await almacen.reescribirTrabajos(cambios);
    existentes.titulares.push(nuevo.titular);
    existentes.copys.push(nuevo.copy);
    rehechos++;
    await registrarLog(env, { tipo: "cambio", origen: "guardian", accion: `«${p.tema}» ya existía (${motivo}): se quitó esa versión, el Redactor escribió una nueva y el Diseñador hace la pieza nueva`, detalle: { trabajo: pieza.id, titularNuevo: nuevo.titular } });
  }
  return { revisados: porRevisar.length, rehechos, enEspera };
}

// --- Cargar en Aprobaciones (pedido de Carlos, 2026-12-08) ---
// «La aprobación está vacía, carga las que están en cola»: los posts y las
// historias de la semana pasan por su cadena aunque los agentes estén en
// pausa (revisión antes del diseño, Redactor, Diseñador y Guardián) y quedan
// esperando su aprobación en vez de ir solos al Publicador. No publica nada:
// lo aprobado sale recién cuando el Publicador esté activo. El anuncio no
// entra (Publicidad sigue en pausa por decisión de Carlos).
const CADENAS_A_APROBACION = ["pieza_imagen", "copy", "keyword", "revision", "publicacion", "encargo_historia", "pieza_historia", "revision_historia", "publicacion_historia"];
const CIERRES_A_APROBACION = ["publicacion", "publicacion_historia"];
async function cadenaHastaAprobacion(env, almacen, semana) {
  let total = 0;
  for (let i = 0; i < 10; i++) {
    const trabajos = (await almacen.listarTrabajos(semana)).filter((t) => CADENAS_A_APROBACION.includes(t.tipo) && !String(t.tema || "").startsWith(PREFIJO_ANUNCIO));
    const cambios = avanzarCola(trabajos, await almacen.hashesPublicados(), { generadorImagen: await generadorListo(env), fuentes: {}, pausados: [] })
      .map((c) => (CIERRES_A_APROBACION.includes(c.tipo) && c.estado === "aprobado" ? { ...c, estado: "esperando_aprobacion" } : c));
    if (!cambios.length) break;
    await almacen.actualizarEstados(cambios);
    total += cambios.length;
  }
  return total;
}
export async function cargarEnAprobacion(env, semana, { fetchFn = fetch } = {}) {
  const almacen = crearAlmacen(env);
  const revision = await revisarAntesDeDisenar(env, semana, { fetchFn, ignorarPausas: true });
  await cadenaHastaAprobacion(env, almacen, semana);
  const imagenes = await crearPiezasPendientes(env, semana, { ignorarPausas: true, tipos: ["pieza_imagen", "pieza_historia"] });
  await cadenaHastaAprobacion(env, almacen, semana);
  const trabajos = await almacen.listarTrabajos(semana);
  const enAprobacion = trabajos.filter((t) => CIERRES_A_APROBACION.includes(t.tipo) && t.estado === "esperando_aprobacion").length;
  const sinImagen = trabajos.filter((t) => ["pieza_imagen", "pieza_historia"].includes(t.tipo) && !t.imagen && !["rechazado", "publicado"].includes(t.estado)).length;
  const resumen = { rehechos: revision.rehechos, repetidosSinRedactor: revision.enEspera, imagenes, enAprobacion, sinImagen };
  await registrarLog(env, { tipo: "cambio", origen: "panel", accion: `Cargar en Aprobaciones: ${enAprobacion} esperan tu aprobación, ${revision.rehechos} repetidos reescritos, ${imagenes} imágenes nuevas${sinImagen ? `, ${sinImagen} sin imagen todavía` : ""}`, detalle: resumen });
  return { ok: true, ...resumen };
}

// `max`: cuántas piezas generar en esta llamada (desde el panel, una; el
// cron de cada 30 minutos, todas las pendientes).
export async function crearPiezasPendientes(env, semana, { max = Infinity, ignorarPausas = false, tipos = ["pieza_anuncio", "pieza_imagen", "pieza_historia"] } = {}) {
  const pausados = ignorarPausas ? [] : await agentesPausados(env);
  // Primero la revisión: un post que ya existe no se diseña.
  if (!pausados.includes("disenador")) await revisarAntesDeDisenar(env, semana, { ignorarPausas });
  const almacen = crearAlmacen(env);
  const pendientes = (await almacen.listarTrabajos(semana)).filter((t) => tipos.includes(t.tipo) && t.estado === "trabajando" && !t.imagen && !trabajoDetenido(t, pausados));
  if (!pendientes.length || !(await generadorListo(env))) return 0;
  const instrucciones = await leerInstrucciones(env, "disenador");
  const delAnuncio = [instrucciones, await leerInstrucciones(env, "publicidad")].filter(Boolean).join(" ");
  let hechas = 0, intentos = 0;
  for (const t of pendientes) {
    if (intentos >= max) break;
    if (!(await bloqueo(env, "generando:" + t.id, 3600))) continue;
    intentos++;
    const delaHistoria = [instrucciones, await leerInstrucciones(env, "historias")].filter(Boolean).join(" ");
    const r = await generarConMotores(env, t.tipo === "pieza_anuncio" ? promptAnuncio(t, delAnuncio) : t.tipo === "pieza_historia" ? promptHistoria(t, delaHistoria) : promptPost(t, instrucciones), { aspecto: t.tipo === "pieza_historia" ? "9:16" : "4:5", calidad: t.tipo === "pieza_historia" ? "normal" : "pro" });
    if (!r.ok) {
      // El bloqueo queda una hora: así no se reintenta en cada visita.
      await registrarError(env, { origen: "disenador", mensaje: `El Diseñador no pudo crear la pieza «${t.tema}»`, detalle: r.error + " · se reintenta en una hora", ruta: t.id });
      await marcarReintento(env, t.id, 3600);
      continue;
    }
    await guardarImagen(env, t.id, r);
    await almacen.ponerImagen(t.id, "media/" + encodeURIComponent(t.id));
    await soltar(env, "generando:" + t.id);
    await marcarReintento(env, t.id, 0);
    hechas++;
  }
  if (hechas) await avanzarYGuardar(almacen, semana, env);
  return hechas;
}
// Imagen guardada: formato actual ("imagen:<id>") o el de la versión
// anterior en producción ("img:<id>" + "img:<id>:mime").
async function leerImagen(env, id) {
  if (!(env && env.CONTROL)) {
    const txt = imagenesLocal.get(id);
    return txt ? JSON.parse(txt) : null;
  }
  const txt = await env.CONTROL.get("imagen:" + id);
  if (txt) return JSON.parse(txt);
  const b64 = await env.CONTROL.get("img:" + id);
  return b64 ? { data: b64, mime: (await env.CONTROL.get("img:" + id + ":mime")) || "image/png" } : null;
}

// Agentes a los que se les puede escribir instrucciones desde su ficha.
const CON_INSTRUCCIONES = AGENTES.map((a) => a.id);
// A quién se le aplican hoy las instrucciones y cómo.
const APLICA_HOY = {
  disenador: "Se agregan al prompt de cada imagen que genera (posts y anuncios).",
  publicidad: "Se agregan al prompt de la pieza del anuncio que le encarga al Diseñador.",
};
const MAX_PROMPT = 8000;
const MAX_VERSIONES_PROMPT = 20;
// Prompts guardados de cada agente (KV "prompts:<id>"): una lista de
// versiones y cuál está en uso. Guardar uno nuevo NO lo activa; se elige en
// la pestaña Agentes. "original" = el prompt base del código.
async function leerPrompts(env, id) {
  const txt = env && env.CONTROL ? await env.CONTROL.get("prompts:" + id) : (getEstado(env).promptsLocal || {})[id];
  try {
    const d = txt ? JSON.parse(txt) : null;
    if (d && Array.isArray(d.versiones)) return { versiones: d.versiones, activo: d.versiones.some((v) => v.id === d.activo) ? d.activo : "original" };
  } catch {}
  return { versiones: [], activo: "original" };
}
async function guardarPrompts(env, id, d) {
  const txt = JSON.stringify({ versiones: d.versiones, activo: d.activo });
  if (env && env.CONTROL) {
    if (d.versiones.length) await env.CONTROL.put("prompts:" + id, txt);
    else await env.CONTROL.delete("prompts:" + id);
  } else (getEstado(env).promptsLocal ||= {})[id] = txt;
}
// Texto del prompt que el agente tiene en uso.
export async function promptEnUso(env, a, nombres) {
  const d = await leerPrompts(env, a.id);
  const v = d.versiones.find((x) => x.id === d.activo);
  return v ? v.texto : promptBaseAgente(a, nombres);
}
const NO_APLICA_HOY = "Quedan guardadas. Hoy este agente trabaja con reglas fijas del código (no envía prompts a un generador); se usarán cuando pase a redactar con un modelo de texto.";
async function leerInstrucciones(env, id) {
  if (env && env.CONTROL) return (await env.CONTROL.get("instrucciones:" + id)) || "";
  return (getEstado(env).instruccionesLocal || {})[id] || "";
}
const MAX_INSTRUCCIONES = 1500;

// Marca de "esta semana ya se sembró": así, si borras todos los trabajos
// de la semana desde la Cola, el plan no vuelve a aparecer solo. En KV en
// línea; sin KV (local y tests), en memoria.
const sembradasLocal = new Set();
async function yaSembrada(env, semana) {
  if (env && env.CONTROL) return (await env.CONTROL.get("sembrado:" + semana)) === "1";
  return sembradasLocal.has(semana);
}
async function marcarSembrada(env, semana) {
  if (env && env.CONTROL) await env.CONTROL.put("sembrado:" + semana, "1");
  else sembradasLocal.add(semana);
}

// Siembra el plan de la semana si aún no existe (idempotente).
async function asegurarPlanSemanal(almacen, semana, env) {
  const existentes = await almacen.listarTrabajos(semana);
  if (existentes.length) {
    if (!(await yaSembrada(env, semana))) await marcarSembrada(env, semana);
    return;
  }
  if (await yaSembrada(env, semana)) return;
  await almacen.guardarTrabajos(await planNuevo(env, semana));
  await marcarSembrada(env, semana);
}

// Temas que mejor rindieron (memoria de Métricas): el plan prioriza su eje.
async function ganadores(env) {
  return temasGanadores(await leerKV(env, "metricas:historial", []));
}

// Temas cuyo post ya salió, de todas las fuentes: el historial de Métricas,
// los textos de la cuenta que leyó el Vigía y los hashes de la cola marcados
// publicados (también los de versiones anteriores, sin link).
export async function temasYaPublicados(env) {
  const historial = await leerKV(env, "metricas:historial", []);
  const temas = new Set(historial.filter((x) => (x.formato || "post") !== "historia" && !x.noExiste).map((x) => x.tema));
  const hashes = new Set(await crearAlmacen(env).hashesPublicados());
  const cuenta = await leerKV(env, "vigia:captions", null);
  const posts = (cuenta && cuenta.posts) || [];
  for (const t of TEMAS_SEMANALES) {
    // Los temas con imagen fija salieron de los primeros posts reales de la cuenta.
    if (t.imagen) temas.add(t.tema);
    else if (hashes.has(hashContenido(t.tema + "|" + t.copy))) temas.add(t.tema);
    else if (posts.length && yaPublicadoEnCuenta(construirCaption(t), posts)) temas.add(t.tema);
    else if (posts.length && posts.some((m) => String(m.caption || "").includes(t.copy.slice(0, 60)))) temas.add(t.tema);
  }
  return [...temas];
}
// Textos ya usados (cuenta, historial y simulaciones): el Redactor los evita.
async function textosYaUsados(env) {
  const cuenta = await leerKV(env, "vigia:captions", null);
  const historial = await leerKV(env, "metricas:historial", []);
  const sim = await leerKV(env, "simulacion:actual", null);
  return [
    ...((cuenta && cuenta.posts) || []).map((m) => m.caption),
    ...historial.map((x) => x.titular || x.tema),
    ...((sim && sim.posts) || []).map((p) => p.titular),
  ].filter(Boolean);
}
// Plan de la semana con temas que no se han publicado y, si hay API de
// Gemini, textos nuevos y más completos del Redactor (modelo Pro). Si
// Gemini falla, queda el texto completo de respaldo y se avisa en Errores.
export async function planNuevo(env, semana, { fetchFn = fetch, simulacion = false } = {}) {
  const yaPublicados = await temasYaPublicados(env);
  const temasGan = await ganadores(env);
  const textos = {};
  const clave = await claveConector(env, "gemini");
  const redactorPausado = !simulacion && (await agentesPausados(env)).includes("redactor");
  if (clave && !redactorPausado) {
    const evitar = await textosYaUsados(env);
    const instrucciones = await leerInstrucciones(env, "redactor");
    const modelos = await elegirModeloTexto(clave, { fetchFn });
    for (const tema of temasDeLaSemana(semana, temasGan, { yaPublicados })) {
      const r = await redactarConGemini(clave, tema, { evitar, instrucciones, fetchFn, modelos }).catch((err) => ({ ok: false, error: String((err && err.message) || err) }));
      if (r.ok) { textos[tema.tema] = r; evitar.push(r.titular, r.copy); }
      else await registrarError(env, { origen: "redactor", mensaje: `El Redactor no pudo escribir con Gemini el post «${tema.tema}»: se usa el texto de respaldo`, detalle: r.error });
    }
  }
  return crearPlanSemanal(semana, { temasGanadores: temasGan, yaPublicados, textos });
}
// Topes de interacción guardados (KV "config"; sin KV, en memoria).
async function interaccionVigente(env) {
  const guardada = env && env.CONTROL ? await leerKV(env, "config", null) : getEstado(env).configLocal;
  return validarConfig(guardada || {}).config.interaccion;
}
// Lista de la pestaña Prospectos (KV "seguidores:competencia"); sin KV, en memoria.
async function leerSeguidoresComp(env) {
  if (env && env.CONTROL) return leerKV(env, "seguidores:competencia", []);
  return getEstado(env).seguidoresLocal || [];
}
async function guardarSeguidoresComp(env, lista) {
  if (env && env.CONTROL) await env.CONTROL.put("seguidores:competencia", JSON.stringify(lista));
  else getEstado(env).seguidoresLocal = lista;
}
async function leerKV(env, clave, porDefecto) {
  if (!(env && env.CONTROL)) return porDefecto;
  const txt = await env.CONTROL.get(clave);
  if (!txt) return porDefecto;
  try { return JSON.parse(txt); } catch { return porDefecto; }
}

// Últimos 4 caracteres de una clave, como los muestra AI Studio: sirven
// para saber cuál se está usando sin revelar el valor.
function fin(clave) {
  return clave ? "…" + String(clave).trim().slice(-4) : "";
}

let estado = null;
function getEstado(env) {
  if (!estado) estado = estadoInicial();
  // Una API guardada desde el panel marca al conector como listo.
  for (const c of estado.conectores) {
    if (c.claveGuardada && !c.desconectado && ["pendiente_secreto", "por_conectar", "sin_verificar"].includes(c.estado)) {
      c.estado = "clave_guardada";
    }
  }
  // Todas las APIs se pegan desde Conectores (KV): ningún conector usa
  // secretos del Worker. Sin token pegado, Instagram y Facebook quedan
  // por conectar.
  estado.promptPruebaImagen = PROMPT_PRUEBA_IMAGEN;
  // Piezas de imagen ya generadas (vista previa en el panel).
  estado.piezas = TEMAS_SEMANALES.filter((t) => t.imagen).map((t) => ({ tema: t.tema, titular: t.titular, imagen: "/" + t.imagen }));
  sincronizarAgentes(estado);
  return calcularTurnos(estado, { reintentos: estado.reintentos || {} });
}

// Verificación REAL de las APIs conectadas (botón del panel): prueba
// cada servicio con la clave pegada en Conectores (KV) y reporta el
// resultado. Las claves nunca se devuelven.
async function verificarApis(env) {
  const resultados = [];
  if (env.CONTROL) {
    try {
      await env.CONTROL.get("pausado");
      resultados.push({ id: "control", nombre: "Control del panel (KV)", ok: true, detalle: "La base de control responde: pausa, conectores y claves guardadas están operativos." });
    } catch {
      resultados.push({ id: "control", nombre: "Control del panel (KV)", ok: false, detalle: "La base de control no respondió." });
    }
  }
  const claveKV = async (id) => (env.CONTROL ? await env.CONTROL.get("clave:" + id) : null);
  // Token de la Página: el pegado en Instagram o Facebook. El token de
  // Meta Ads es otro permiso y no se mezcla con este.
  const tokenMeta = (await claveKV("instagram")) || (await claveKV("facebook"));
  const origenMeta = "panel " + fin(tokenMeta);
  if (tokenMeta) {
    try {
      const r = await fetch("https://graph.facebook.com/v21.0/me?access_token=" + encodeURIComponent(tokenMeta), { signal: AbortSignal.timeout(15000) });
      const d = await r.json();
      if (r.ok) resultados.push({ id: "meta", nombre: "Meta (Instagram / Facebook)", ok: true, detalle: `Token válido (${origenMeta}): ${d.name || d.id || "cuenta verificada"}.` });
      else resultados.push({ id: "meta", nombre: "Meta (Instagram / Facebook)", ok: false, detalle: `Meta rechazó el token (${origenMeta}): puede estar vencido o revocado.` });
    } catch {
      resultados.push({ id: "meta", nombre: "Meta (Instagram / Facebook)", ok: false, detalle: "Sin respuesta de Meta (red o tiempo agotado)." });
    }
  } else {
    resultados.push({ id: "meta", nombre: "Meta (Instagram / Facebook)", ok: null, detalle: "Sin token asignado: la publicación real aún no está conectada." });
  }
  // Google Maps: búsqueda mínima real (solo ids, el nivel sin costo de
  // Places API) para confirmar que la API sirve para buscar negocios.
  const claveMaps = await claveKV("google-maps");
  if (claveMaps) resultados.push(await verificarGoogleMaps(claveMaps));
  if (tokenMeta) {
    try {
      const r = await fetch(`https://graph.facebook.com/${META.version}/${META.igId}?fields=username,followers_count,media_count&access_token=` + encodeURIComponent(tokenMeta), { signal: AbortSignal.timeout(15000) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) resultados.push({ id: "instagram-datos", nombre: "Instagram @solvatek.cl (datos reales)", ok: true, detalle: `@${d.username}: ${d.followers_count} seguidores, ${d.media_count} publicaciones. Métricas y el Publicador pueden usar la cuenta.` });
      else resultados.push({ id: "instagram-datos", nombre: "Instagram @solvatek.cl (datos reales)", ok: false, detalle: "El token no pudo leer la cuenta de Instagram: revisa los permisos de la app de Meta." });
    } catch {
      resultados.push({ id: "instagram-datos", nombre: "Instagram @solvatek.cl (datos reales)", ok: false, detalle: "Sin respuesta de Meta al leer Instagram." });
    }
  }
  const claveGemini = await claveKV("gemini");
  if (claveGemini) resultados.push(await verificarGemini(claveGemini));
  const claveGitHub = await claveKV("github");
  if (claveGitHub) resultados.push(await verificarGitHub(claveGitHub));
  for (const c of getEstado(env).conectores) {
    if (c.claveGuardada && !["google-maps", "gemini", "instagram", "facebook", "github"].includes(c.id)) {
      resultados.push({ id: c.id, nombre: c.nombre, ok: null, detalle: "Tiene una clave guardada en el panel; este servicio no ofrece una verificación remota simple." });
    }
  }
  await guardarVerificacion(env, resultados);
  for (const r of resultados.filter((x) => x.ok === false))
    await registrarError(env, { origen: "verificacion", mensaje: `${r.nombre}: la verificación falló`, detalle: r.detalle });
  return resultados;
}

// Última verificación por conector, para mostrar el estado de cada API en
// el detalle de los agentes. El resultado "meta" vale para Instagram y Facebook.
const verificacionLocal = {};
async function guardarVerificacion(env, resultados) {
  const fecha = new Date().toISOString();
  const porConector = {};
  for (const r of resultados) {
    const ids = r.id === "meta" ? ["instagram", "facebook"] : [r.id];
    for (const id of ids) porConector[id] = { ok: r.ok, detalle: r.detalle, fecha };
  }
  if (env && env.CONTROL) await env.CONTROL.put("verificacion", JSON.stringify(porConector));
  else Object.assign(verificacionLocal, porConector);
}

// Gemini: listar los modelos disponibles es gratis y confirma que la API
// sirve; la clave va en la cabecera, nunca en la URL.
// GitHub: el token debe poder escribir en el repositorio del archivo.
export async function verificarGitHub(clave, fetchFn = fetch) {
  const base = { id: "github", nombre: "GitHub (archivo de imágenes)" };
  try {
    const r = await fetchFn(`https://api.github.com/repos/${ARCHIVO.repo}`, { headers: { authorization: "Bearer " + clave, accept: "application/vnd.github+json", "user-agent": "solvatek-social-agents" }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return { ...base, ok: false, detalle: `GitHub rechazó el token (${r.status}): revisa que tenga acceso a ${ARCHIVO.repo}.` };
    const d = await r.json().catch(() => ({}));
    if (d.permissions && d.permissions.push === false) return { ...base, ok: false, detalle: `El token ve ${ARCHIVO.repo} pero no puede escribir: dale «Contents: Read and write».` };
    return { ...base, ok: true, detalle: `Token válido: las imágenes se archivan en ${ARCHIVO.repo}, rama ${ARCHIVO.rama}, cada ${ARCHIVO.cadaDias} días.` };
  } catch {
    return { ...base, ok: false, detalle: "Sin respuesta de GitHub (red o tiempo agotado)." };
  }
}

export async function verificarGemini(clave) {
  const base = { id: "gemini", nombre: "Gemini (imágenes y textos)" };
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", { headers: { "x-goog-api-key": clave }, signal: AbortSignal.timeout(15000) });
    const d = await r.json().catch(() => ({}));
    if (r.ok && Array.isArray(d.models)) {
      const imagen = d.models.some((m) => /image/i.test(m.name || ""));
      return { ...base, ok: true, detalle: `API válida (${fin(clave)}): ${d.models.length} modelos disponibles${imagen ? ", incluidos los de imagen" : "; no aparecen modelos de imagen en esta cuenta"}.` };
    }
    const motivo = (d.error && (d.error.status || d.error.message)) || "HTTP " + r.status;
    return { ...base, ok: false, detalle: `Google rechazó la API de Gemini (${fin(clave)}): ${motivo}. Revisa que la API esté activa en Google AI Studio.` };
  } catch {
    return { ...base, ok: false, detalle: "Sin respuesta de Gemini (red o tiempo agotado)." };
  }
}

// Prueba real de generación de imagen con Gemini. Elige un modelo de
// imagen de los que lista la cuenta (primero los «flash-image», más
// baratos). La imagen vuelve al panel y no se guarda en ninguna parte.
export const PROMPT_PRUEBA_IMAGEN = "Pieza vertical 4:5 para Instagram de Solvatek, empresa chilena de desarrollo web y sistemas de gestión para pymes. Ilustración plana y moderna de un notebook y un celular mostrando una tienda en línea. Fondo negro #171310, acentos naranjo #FF5C00 y texto blanco. Texto dentro de la imagen, en español y bien escrito: titular grande «Tu tienda abierta las 24 horas», debajo en naranjo «Páginas web para pymes» y abajo pequeño «solvatek.cl». Ningún otro texto ni logos de otras marcas.";
const MODELO_IMAGEN_RESPALDO = "gemini-2.5-flash-image";

// `calidad: "pro"`: primero los modelos Pro de imagen (mejor texto dentro
// de la imagen y más resolución); si la cuenta no tiene, el de siempre.
export async function elegirModeloImagen(clave, { calidad = "normal" } = {}) {
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": clave }, signal: AbortSignal.timeout(15000) });
    const d = await r.json().catch(() => ({}));
    const candidatos = (d.models || [])
      .filter((m) => /gemini.*image/i.test(m.name || "") && (!m.supportedGenerationMethods || m.supportedGenerationMethods.includes("generateContent")))
      .map((m) => m.name.replace(/^models\//, ""));
    const orden = (n) => (calidad === "pro" ? (/pro-image/.test(n) ? -10 - Number((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0) : 0) : 0) + (/flash-image/.test(n) ? 0 : /nano-banana/.test(n) ? 1 : 2) + (/preview|exp/.test(n) ? 0.5 : 0);
    candidatos.sort((a, b) => orden(a) - orden(b));
    return candidatos[0] || MODELO_IMAGEN_RESPALDO;
  } catch {
    return MODELO_IMAGEN_RESPALDO;
  }
}

export async function generarImagenPrueba(clave, prompt, { aspecto = "4:5", calidad = "normal" } = {}) {
  const modelo = await elegirModeloImagen(clave, { calidad });
  // Los modelos nuevos aceptan tamaño 2K (más nitidez y mejor texto); el 2.5 flash no.
  const imageConfig = { aspectRatio: aspecto, ...(calidad === "pro" && !/2\.5-flash-image/.test(modelo) ? { imageSize: "2K" } : {}) };
  const inicio = Date.now();
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": clave },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ["TEXT", "IMAGE"], imageConfig },
    }),
    signal: AbortSignal.timeout(90000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const motivo = (d.error && (d.error.message || d.error.status)) || "HTTP " + r.status;
    return { ok: false, modelo, error: `Gemini rechazó la generación con ${modelo}: ${motivo}` };
  }
  const partes = (d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || [];
  const img = partes.find((p) => p.inlineData || p.inline_data);
  if (!img) {
    const razon = (d.candidates && d.candidates[0] && d.candidates[0].finishReason) || (d.promptFeedback && d.promptFeedback.blockReason) || "sin imagen en la respuesta";
    return { ok: false, modelo, error: `Gemini respondió sin imagen (${razon}). Prueba con otra descripción.` };
  }
  const datos = img.inlineData || img.inline_data;
  return { ok: true, modelo, segundos: Math.round((Date.now() - inicio) / 100) / 10, mime: datos.mimeType || datos.mime_type || "image/png", imagen: datos.data };
}

let ultimaPruebaLocal = 0;

export async function verificarGoogleMaps(clave) {
  const base = { id: "google-maps", nombre: "Google Maps (búsqueda de negocios)" };
  try {
    const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: { "content-type": "application/json", "X-Goog-Api-Key": clave, "X-Goog-FieldMask": "places.id" },
      body: JSON.stringify({ textQuery: "panadería en Santiago de Chile", pageSize: 1 }),
      signal: AbortSignal.timeout(15000),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok) return { ...base, ok: true, detalle: `API válida (${fin(clave)}): la búsqueda de negocios en Google Maps responde.` };
    const motivo = (d.error && (d.error.status || d.error.message)) || "HTTP " + r.status;
    return { ...base, ok: false, detalle: `Google rechazó la API (${fin(clave)}): ${motivo}. Revisa que la «Places API (New)» esté activada y que la API no tenga restricciones que la bloqueen.` };
  } catch {
    return { ...base, ok: false, detalle: "Sin respuesta de Google Maps (red o tiempo agotado)." };
  }
}

// Desde el 2026-12-03, por orden expresa de Carlos, ni pausar/reanudar
// ni desconectar/reconectar conectores piden clave en el panel.


// El control del dueño (pausa y desconexiones) se guarda en KV (binding
// CONTROL): la memoria del Worker no es consistente entre nodos, y la
// pausa tiene que valer en todas partes al instante.
async function cargarControl(env) {
  const e = getEstado(env);
  e.semana = inicioSemana();
  // Sin KV (desarrollo local) la bandera de inicio fresco vive en memoria.
  let fresco = !!e.inicioFresco;
  if (env && env.CONTROL) {
    const p = await env.CONTROL.get("pausado");
    if (p !== null) e.pausado = p === "1";
    // Inicio fresco: cola vaciada a propósito; al reanudar se genera el plan.
    fresco = (await env.CONTROL.get("inicio_fresco")) === "1";
    const d = await env.CONTROL.get("desconectados");
    if (d) for (const id of JSON.parse(d)) fijarConector(e, id, false);
    e.agentesPausados = await agentesPausados(env);
    // APIs guardadas desde el panel: solo se marca que existen; el valor
    // jamás sale del KV ni se incluye en el estado que ve el panel.
    for (const c of e.conectores) {
      const guardada = await env.CONTROL.get("clave:" + c.id);
      c.claveGuardada = guardada !== null;
      if (guardada) c.finClave = fin(guardada);
      else delete c.finClave;
    }
  }
  e.inicioFresco = fresco;
  // Última verificación de cada API (para el detalle de los agentes).
  let verif = verificacionLocal;
  if (env && env.CONTROL) {
    const txt = await env.CONTROL.get("verificacion");
    verif = txt ? JSON.parse(txt) : {};
  }
  for (const c of e.conectores) {
    if (verif[c.id] && c.claveGuardada) c.verificacion = verif[c.id];
    else delete c.verificacion;
  }
  // Instrucciones que le dejas a un agente (hoy: el Diseñador).
  for (const a of e.agentes) {
    if (!CON_INSTRUCCIONES.includes(a.id)) continue;
    a.instrucciones = env && env.CONTROL ? (await env.CONTROL.get("instrucciones:" + a.id)) || "" : (e.instruccionesLocal || {})[a.id] || "";
  }
  // Ritmos de publicación e interacción: KV "config"; sin KV, en memoria.
  let guardada = e.configLocal || null;
  if (env && env.CONTROL) {
    const txt = await env.CONTROL.get("config");
    guardada = txt ? JSON.parse(txt) : null;
  }
  e.config = validarConfig(guardada || {}).config;
  // La cola sale siempre del almacén (D1 en línea): todos los nodos ven lo
  // mismo y las aprobaciones no se pierden cuando el Worker se reinicia.
  const almacen = crearAlmacen(env);
  if (!fresco) await asegurarPlanSemanal(almacen, e.semana, env);
  if (!fresco && !e.pausado) await avanzarYGuardar(almacen, e.semana, env);
  e.trabajos = await almacen.listarTrabajos(e.semana);
  e.publicados = await almacen.hashesPublicados();
  e.reintentos = await leerReintentos(env, e.trabajos);
  await cargarCrecimiento(env, e);
}

// Datos que no son trabajos de la cola: prospectos, métricas reales,
// informe del lunes, radar, visitas y contactos del sitio (KV).
async function cargarCrecimiento(env, e) {
  e.prospectos = await leerKV(env, "prospectos", []);
  e.seguimientosPendientes = seguimientosPendientes(e.prospectos);
  e.historialMetricas = await leerKV(env, "metricas:historial", []);
  e.rendimiento = resumenRendimiento(e.historialMetricas);
  e.informeSemanal = await leerKV(env, "informe", null);
  e.radarCompetencia = await leerKV(env, "radar", []);
  e.webVisitas = await leerKV(env, "web:visitas", null);
  const contactos = await leerKV(env, "contactos_web", []);
  e.contactosWeb = contactos.filter((c) => !c.pais || c.pais === "CL");
  e.contactosWebTotal = contactos.length;
  e.registroPublicacion = { ...registroVacio(), ...(await leerKV(env, "pub:registro", {})) };
}
// Escrituras separadas por clave: pausar nunca reescribe la lista de
// desconectados ni al revés. Así, una lectura KV aún no propagada en un
// nodo no puede revertir el cambio que hizo otro nodo (la pausa se perdía
// o volvía sola por esa reescritura cruzada).
async function guardarPausa(env) {
  if (!env || !env.CONTROL) return;
  await env.CONTROL.put("pausado", getEstado(env).pausado ? "1" : "0");
}
async function guardarDesconectados(env) {
  if (!env || !env.CONTROL) return;
  const e = getEstado(env);
  await env.CONTROL.put("desconectados", JSON.stringify(e.conectores.filter((c) => c.desconectado).map((c) => c.id)));
}

// Al publicar un post, sus imágenes generadas se borran para no llenar la
// base: la publicación ya vive en Instagram/Facebook. Las plantillas fijas
// del panel (assets/…) no se tocan porque las reutilizan otros posts.
export const esImagenGenerada = (ruta) => !!ruta && !String(ruta).startsWith("assets/");
async function limpiarImagenesPost(env, almacen, post) {
  // La copia en JPEG que se armó para Meta ya no hace falta.
  if (env && env.CONTROL) await env.CONTROL.delete("imagen:" + ID_JPEG + post.id);
  else imagenesLocal.delete(ID_JPEG + post.id);
  // Con GitHub conectado, las imágenes esperan al archivo de cada 3 días:
  // se copian al repositorio y recién ahí se borran de Cloudflare.
  if (await claveConector(env, "github")) return;
  const e = getEstado(env);
  const piezas = e.trabajos.filter((t) => t.semana === post.semana && t.tema === post.tema && (t.tipo === "pieza_imagen" || t.tipo === "pieza_historia") && esImagenGenerada(t.imagen));
  if (!piezas.length) return;
  const ids = piezas.map((t) => t.id);
  await almacen.quitarImagenes(ids);
  if (env && env.CONTROL) for (const id of ids) await env.CONTROL.delete("imagen:" + id);
  for (const t of piezas) { delete t.imagen; t.imagenBorrada = true; }
}

// --- Publicador real ---
// Publica en Instagram y Facebook los posts que aprobaste («aprobado»),
// con el veredicto de calidad, la ventana 09:00–21:00 y los topes de
// Meta. Sin token de Meta en Conectores, el post espera con el motivo.
const FALTA_TOKEN = "falta el token de la Página de Meta en Conectores (Instagram o Facebook)";

// --- Formato de la imagen antes de subirla a Meta ---
// Instagram solo publica JPEG (Facebook acepta más formatos, pero el mismo
// archivo sale a las dos redes). El Publicador lee la imagen, reconoce su
// formato real y, si no es JPEG, guarda una copia convertida (7 días) que
// se sirve en /media/jpg-<id del trabajo>. Si no puede leer la imagen la
// deja como está (Meta dirá si le falta algo).
const ID_JPEG = "jpg-";
async function bytesDeImagen(env, url, baseUrl) {
  const base = String(baseUrl || "").replace(/\/$/, "");
  if (!base || !String(url).startsWith(base + "/")) return null;
  const ruta = String(url).slice(base.length + 1);
  const media = ruta.match(/^media\/([^/?#]+)$/);
  if (media) {
    const d = await leerImagen(env, decodeURIComponent(media[1]));
    return d ? deBase64(d.data) : null;
  }
  if (!(env && env.ASSETS)) return null;
  const r = await env.ASSETS.fetch(new Request(url));
  return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
}
export async function imagenParaMeta(env, { url, id, baseUrl }) {
  if (!url || url === "pendiente") return { ok: true, url };
  const bytes = await bytesDeImagen(env, url, baseUrl).catch(() => null);
  if (!bytes) return { ok: true, url, formato: null };
  const formato = detectarFormato(bytes);
  if (formato === FORMATO_META) return { ok: true, url, formato };
  const nombre = NOMBRE_FORMATO[formato] || "formato desconocido";
  try {
    const jpeg = await convertirAJpeg(env, bytes);
    await guardarImagen(env, ID_JPEG + id, { mime: FORMATO_META, imagen: aBase64(jpeg) }, 7);
    return { ok: true, url: String(baseUrl).replace(/\/$/, "") + "/media/" + encodeURIComponent(ID_JPEG + id), formato, convertida: nombre };
  } catch (err) {
    return { ok: false, formato, error: `la imagen está en ${nombre}, Instagram solo acepta JPEG y no se pudo convertir (${String((err && err.message) || err)})` };
  }
}
export async function ejecutarPublicacion(env, { soloId = null, ahora = new Date(), fetchFn = fetch, baseUrl = urlPublica(env) } = {}) {
  const e = getEstado(env);
  if (e.pausado || e.inicioFresco) return { ok: true, omitido: e.pausado ? "sistema en pausa" : "inicio fresco" };
  if (await agentePausado(env, "publicador")) return { ok: true, omitido: "Publicador en pausa" };
  const almacen = crearAlmacen(env);
  const trabajos = await almacen.listarTrabajos(e.semana);
  const posts = trabajos.filter((t) => t.tipo === "publicacion" && t.estado === "aprobado" && (!soloId || t.id === soloId));
  if (!posts.length) return { ok: true, sinPendientes: true };
  const de = (post, tipo) => trabajos.find((x) => x.tema === post.tema && x.tipo === tipo) || {};
  const fichas = posts.map((t) => {
    const pieza = de(t, "pieza_imagen"), copy = de(t, "copy");
    return { ...t, titular: pieza.detalle, copy: copy.detalle, hashtags: copy.hashtags || [], imagen: t.imagen || pieza.imagen, textoEnImagen: pieza.detalle, paleta: [...PALETA_MARCA] };
  });
  const ig = e.conectores.find((c) => c.id === "instagram");
  const token = ig && ig.desconectado ? null : await tokenMeta(env);
  if (token) {
    // Antes de subir: ¿el Vigía ve riesgo de bloqueo? ¿el post ya está en la cuenta?
    const control = await controlAntesDePublicar(env, { token, fetchFn, ahora });
    const salen = [];
    for (const f of fichas) {
      const original = posts.find((p) => p.id === f.id);
      const motivo = control.espera || repetidoEnCuenta(f, control, "post");
      if (!motivo) { salen.push(f); continue; }
      if (motivo.bloquear) {
        await almacen.guardarPublicacion({ ...original, estado: "bloqueado", motivoRechazo: "Bloqueado por el Publicador: " + motivo.texto }, "aprobado");
        await registrarError(env, { origen: "publicador", mensaje: `No se subió «${f.tema}»: ${motivo.texto}` });
      } else if (original.esperaIntervalo !== motivo.texto) await almacen.guardarPublicacion({ ...original, esperaIntervalo: motivo.texto }, "aprobado");
    }
    fichas.splice(0, fichas.length, ...salen);
    // Formato: lo que no sea JPEG se convierte; si no se puede, el post espera.
    const listas = [];
    for (const f of fichas) {
      const original = posts.find((p) => p.id === f.id);
      const url = f.imagen ? baseUrl.replace(/\/$/, "") + "/" + String(f.imagen).replace(/^\//, "") : null;
      const img = await imagenParaMeta(env, { url, id: f.id, baseUrl });
      if (img.ok) {
        if (img.convertida) {
          f.imagenUrl = img.url;
          await registrarLog(env, { tipo: "publicacion", origen: "publicador", accion: `Imagen de «${f.tema}» convertida de ${img.convertida} a JPEG para Instagram`, detalle: { trabajo: f.id } });
        }
        listas.push(f);
      } else if (original.esperaIntervalo !== img.error) {
        await almacen.guardarPublicacion({ ...original, esperaIntervalo: img.error }, "aprobado");
        await registrarError(env, { origen: "publicador", mensaje: `«${f.tema}» espera: ${img.error}` });
      }
    }
    fichas.splice(0, fichas.length, ...listas);
    if (!fichas.length) { e.trabajos = await almacen.listarTrabajos(e.semana); return { ok: true, resumen: { publicados: 0, enEspera: posts.length } }; }
  }
  if (!token) {
    for (const t of posts) if (t.esperaIntervalo !== FALTA_TOKEN) {
      await almacen.guardarPublicacion({ ...t, esperaIntervalo: FALTA_TOKEN }, "aprobado");
      await registrarError(env, { origen: "publicador", mensaje: `«${t.tema}» está aprobado pero no puede salir: ${FALTA_TOKEN}` });
    }
    return { ok: false, error: FALTA_TOKEN };
  }
  const fallas = [];
  const ctx = {
    estado: { trabajos: fichas, publicados: await almacen.hashesPublicados() },
    token, ahora, fetchFn, baseUrl,
    registro: { ...registroVacio(), ...(await leerKV(env, "pub:registro", {})) },
    registrarError: (_origen, mensaje) => fallas.push(mensaje),
    // El veredicto pidió otra imagen: el Diseñador la genera de nuevo.
    generarImagen: async (t) => {
      const r = await generarConMotores(env, promptPiezaPro({ titular: t.titular, tema: t.tema, eje: (TEMAS_SEMANALES.find((x) => x.tema === t.tema) || {}).eje }), { calidad: "pro" });
      if (!r.ok) return null;
      await guardarImagen(env, t.id, r);
      const img = await imagenParaMeta(env, { url: baseUrl + "/media/" + encodeURIComponent(t.id), id: t.id, baseUrl });
      if (!img.ok) return null;
      return { imagenUrl: img.url, textoEnImagen: t.titular, paleta: [...PALETA_MARCA] };
    },
  };
  const resumen = await procesarColaPublicacion(ctx);
  if (env && env.CONTROL) await env.CONTROL.put("pub:registro", JSON.stringify(ctx.registro));
  let historial = await leerKV(env, "metricas:historial", []);
  let historialCambio = false;
  for (const f of fichas) {
    const original = posts.find((p) => p.id === f.id);
    if (!original) continue;
    const guardado = { ...original };
    for (const k of ["estado", "imagenUrl", "generaciones", "esperaIntervalo", "publicacionId", "link", "publicacionFacebookId", "linkFacebook", "publicadoEn", "motivoBloqueo"]) {
      if (f[k] === undefined) delete guardado[k];
      else guardado[k] = f[k];
    }
    if (f.estado === "bloqueado") guardado.motivoRechazo = "Bloqueado por el Publicador: " + f.motivoBloqueo;
    if (JSON.stringify(guardado) === JSON.stringify(original)) continue;
    await almacen.guardarPublicacion(guardado, "aprobado");
    if (guardado.estado === "publicado") {
      await registrarLog(env, { tipo: "publicacion", origen: "publicador", accion: `Publicado «${guardado.tema}» en Instagram y Facebook`, detalle: { trabajo: guardado.id, instagram: guardado.link || null, facebook: guardado.linkFacebook || null, publicadoEn: guardado.publicadoEn } });
      await limpiarImagenesPost(env, almacen, guardado);
      if (guardado.publicacionId && !historial.some((x) => x.mediaId === guardado.publicacionId)) {
        historial = registrarEnHistorial(historial, { trabajoId: guardado.id, fechaISO: guardado.publicadoEn, tema: guardado.tema, titular: f.titular || null, copy: f.copy || null, eje: (TEMAS_SEMANALES.find((x) => x.tema === guardado.tema) || {}).eje || "", formato: "post", mediaId: guardado.publicacionId, link: guardado.link || null, linkFacebook: guardado.linkFacebook || null, metricas: null });
        historialCambio = true;
      }
    }
  }
  if (historialCambio && env && env.CONTROL) await env.CONTROL.put("metricas:historial", JSON.stringify(historial));
  for (const m of fallas) await registrarError(env, { origen: "publicador", mensaje: m });
  e.trabajos = await almacen.listarTrabajos(e.semana);
  return { ok: true, resumen };
}

// Contador del encabezado del panel: cuándo es el próximo turno del
// Publicador para un post, y si hay algo que lo frene.
export async function proximaPublicacion(env, ahora = new Date()) {
  const e = getEstado(env);
  const config = validarConfig((await leerKV(env, "config", null)) || {}).config;
  const historial = await leerKV(env, "metricas:historial", []);
  const fechas = historial.filter((x) => (x.formato || "post") !== "historia").map((x) => x.fechaISO).filter(Boolean);
  const pausados = await agentesPausados(env);
  const cuando = proximoTurno(config, fechas, ahora);
  const listos = (e.trabajos || []).filter((t) => t.tipo === "publicacion" && t.estado === "aprobado").length;
  const pausa = e.pausado ? "el sistema está en pausa" : pausados.includes("publicador") ? "el Publicador está en pausa" : null;
  const horario = puedePublicar(config, fechas, ahora);
  return { cuando: cuando ? cuando.toISOString() : null, listos, pausa, zona: config.zonaHoraria, esperando: queFaltaParaPublicar(e, pausados, { horario, inicioFresco: e.inicioFresco }) };
}
// «Esperando: …»: qué falta para que salga el próximo post de la semana.
const PASOS_POST = [["pieza_imagen", "que el Diseñador genere la imagen"], ["copy", "que el Redactor escriba el texto"], ["keyword", "que SEO elija la keyword"], ["revision", "la revisión del Guardián"]];
export function queFaltaParaPublicar(e, pausados = [], { horario = { ok: true }, inicioFresco = false } = {}) {
  const nombre = (id) => (AGENTES.find((a) => a.id === id) || {}).nombre || id;
  if (e.pausado) return inicioFresco ? "que reanudes el sistema (al reanudar se arma el plan de la semana)" : "que reanudes el sistema (botón Reanudar)";
  const trabajos = e.trabajos || [];
  const posts = trabajos.filter((t) => t.tipo === "publicacion");
  if (!posts.length) return "el plan de la semana (lo arma el Orquestador)";
  if (posts.some((t) => t.estado === "aprobado")) {
    if (pausados.includes("publicador")) return "que reanudes al Publicador: hay un post listo";
    return horario.ok ? "la próxima vuelta del Publicador (cada 30 min): hay un post listo" : "su turno: " + horario.motivo;
  }
  const pendientes = posts.filter((t) => !["publicado", "rechazado"].includes(t.estado));
  if (!pendientes.length) return "el plan de la próxima semana: los posts de esta semana ya salieron";
  const post = pendientes[0];
  const grupo = trabajos.filter((t) => t.tema === post.tema);
  for (const [tipo, texto] of PASOS_POST) {
    const t = grupo.find((x) => x.tipo === tipo);
    if (!t || t.estado === "aprobado" || (tipo === "pieza_imagen" && t.imagen && t.estado !== "bloqueado")) continue;
    if (t.estado === "bloqueado") return `«${post.tema}» está bloqueado: ${String(t.motivoRechazo || texto).replace(/^Bloqueado( por [^:]+)?:\s*/, "")}`;
    if (pausados.includes(t.agente)) return `${texto}, pero ${nombre(t.agente)} está en pausa («${post.tema}»)`;
    return `${texto} («${post.tema}»)`;
  }
  if (post.estado === "esperando_aprobacion") return `tu aprobación de «${post.tema}» (pestaña Aprobaciones)`;
  if (pausados.includes("publicador")) return "que reanudes al Publicador";
  return `que el Publicador reciba «${post.tema}»`;
}

// --- Simulador de producción (pestaña Simulador) ---
// Pasa un plan por los mismos pasos que producción (Diseñador, Redactor,
// SEO, Guardián, Publicador). Sin `trabajos`, usa la cola de esta semana.
// No publica ni envía nada a Meta.
// Agentes que trabajan en una semana de producción. Con `agentesActivos`
// el simulador los activa solo dentro de la simulación: las pausas reales
// no se tocan y en producción todo sigue como esté.
export const AGENTES_SIMULACION = ["orquestador", "disenador", "redactor", "seo", "guardian", "publicador", "historias", "publicidad", "vigia", "interaccion"];
const ESTADO_EN_CADENA = { en_cola: "en cola", trabajando: "trabajando", esperando_aprobacion: "espera tu aprobación", aprobado: "listo", bloqueado: "bloqueado", rechazado: "rechazado", publicado: "publicado" };
// La misma cadena de producción (avanzarCola) sobre una copia de la cola,
// con esos agentes activos, hasta que ninguno tenga nada más que hacer.
function correrCadenaSimulada(trabajos, publicados) {
  const cola = trabajos.map((t) => ({ ...t }));
  for (let vuelta = 0; vuelta < 10; vuelta++) {
    const cambios = avanzarCola(cola, publicados, { generadorImagen: true, fuentes: {}, pausados: [] });
    if (!cambios.length) break;
    for (const { desde, ...c } of cambios) {
      const i = cola.findIndex((t) => t.id === c.id);
      if (i >= 0) cola[i] = c;
    }
  }
  return cola;
}
export async function simularProduccion(env, { ahora = new Date(), baseUrl = "", trabajos: dados = null, semana: semanaDada = null, comentarios, agentesActivos = false } = {}) {
  const e = getEstado(env);
  const semanaSim = semanaDada || e.semana;
  const pausadosReales = await agentesPausados(env);
  const pausados = agentesActivos ? pausadosReales.filter((id) => !AGENTES_SIMULACION.includes(id)) : pausadosReales;
  const config = validarConfig((await leerKV(env, "config", null)) || {}).config;
  const historial = await leerKV(env, "metricas:historial", []);
  const cuentaCache = await leerKV(env, "vigia:captions", null);
  const control = { historial, posts: cuentaCache && cuentaCache.posts ? cuentaCache.posts : null };
  const publicados = await crearAlmacen(env).hashesPublicados();
  const base0 = dados || (e.trabajos && e.trabajos.length ? e.trabajos : crearPlanSemanal(e.semana));
  const trabajos = agentesActivos ? correrCadenaSimulada(base0, publicados) : base0;
  const insDis = await leerInstrucciones(env, "disenador");
  // Las mismas instrucciones que usa el Diseñador en producción para cada tipo de pieza.
  const insHistoria = [insDis, await leerInstrucciones(env, "historias")].filter(Boolean).join(" ");
  const insAnuncio = [insDis, await leerInstrucciones(env, "publicidad")].filter(Boolean).join(" ");
  const imagen =(t) => (t && t.imagen ? (/^https?:/.test(t.imagen) ? t.imagen : "/" + String(t.imagen).replace(/^\//, "").replace(/^api\/imagen\//, "media/")) : null);
  const fechasPosts = historial.filter((x) => (x.formato || "post") !== "historia").map((x) => x.fechaISO).filter(Boolean);
  const fechasHistorias = await leerKV(env, "historias:fechas", []);
  const informe = await leerKV(env, "vigia:informe", null);
  const riesgo = informe && informe.nivel === "riesgo" && ahora - new Date(informe.fecha) < VIGIA_VIGENTE_MS;
  const bloqueoProduccion = e.pausado ? "el sistema está en pausa" : pausadosReales.includes("publicador") ? "el Publicador está en pausa" : riesgo ? "el Vigía ve riesgo de bloqueo" : null;
  // Con los agentes activos solo frena lo que frenaría a producción andando: el Vigía.
  const bloqueoGeneral = agentesActivos ? (riesgo ? "el Vigía ve riesgo de bloqueo" : null) : bloqueoProduccion;
  // Cadena de agentes de un tema: qué hizo cada uno y si el cierre la recibió.
  const nombreAgente = (id) => (AGENTES.find((a) => a.id === id) || {}).nombre || id;
  const pasoCadena = (g, cierre, recibe) => {
    const piezas = g.filter((t) => t !== cierre && ["disenador", "redactor", "seo", "guardian", "historias", "publicidad"].includes(t.agente));
    const texto = piezas.map((t) => `${nombreAgente(t.agente)}: ${t.errorImagen ? "no pudo generar la imagen" : ESTADO_EN_CADENA[t.estado] || t.estado}`).join(" · ");
    const listo = cierre && ["aprobado", "esperando_aprobacion"].includes(cierre.estado);
    const trabado = piezas.find((t) => t.errorImagen || t.estado === "bloqueado" || t.estado === "rechazado");
    return ["Cadena de agentes", texto + (listo ? " → " + recibe : trabado ? " → no avanza" + (trabado.motivoRechazo ? ": " + trabado.motivoRechazo : "") : ""), listo ? true : trabado ? false : null];
  };
  // Qué pasaría con la pieza con los agentes activos.
  const pasoResultado = (cierre, motivos, horario, siLista) => {
    const no = motivos.find(Boolean);
    if (no) return ["Se publicaría", "no: " + no, false];
    if (!cierre || !["aprobado", "esperando_aprobacion"].includes(cierre.estado)) return ["Se publicaría", "cuando la cadena de agentes termine", null];
    return ["Se publicaría", siLista || (horario.ok ? "sí, ahora mismo" : "sí, en su ventana (" + horario.motivo + ")"), true];
  };
  const pasoDisenador = (nombre, pieza) => {
    if (pieza.errorImagen) return [nombre, "no pudo generarla: " + pieza.errorImagen, false];
    if (pieza.motor) return [nombre, `generada con ${pieza.motor}${pieza.segundos ? " en " + pieza.segundos + " s" : ""}`, true];
    return [nombre, imagen(pieza) ? "lista" : "la generaría Gemini con el prompt de abajo", !!imagen(pieza) || null];
  };
  const grupos = new Map();
  for (const t of trabajos) { if (!grupos.has(t.tema)) grupos.set(t.tema, []); grupos.get(t.tema).push(t); }
  // Una cola creada antes de que existiera Historias no tiene historias:
  // se simulan con el plan que arma producción cada lunes.
  let historiasDelPlan = false;
  if (!trabajos.some((t) => t.tipo === "publicacion_historia")) {
    for (const t of crearPlanSemanal(semanaSim).filter((x) => String(x.tema).startsWith(PREFIJO_HISTORIA))) {
      if (!grupos.has(t.tema)) grupos.set(t.tema, []);
      grupos.get(t.tema).push(t);
      historiasDelPlan = true;
    }
  }
  // Lo ya publicado: estado en la cola y link del historial de Métricas.
  const pasoPublicado = (post, tema, formato) => {
    if (post.estado !== "publicado") return null;
    const real = historial.filter((x) => x.tema === tema && (formato === "historia" ? x.formato === "historia" : x.formato !== "historia"));
    if (real.length) return ["Ya publicado", `salió ${real.length} vez/veces (${real.map((x) => String(x.fechaISO).slice(0, 16).replace("T", " ") + " UTC" + (x.link ? " · " + x.link : "")).join("; ")})`, true];
    return ["Ya publicado", "la cola lo marca publicado, pero no está en el historial de Métricas ni tiene link: lo marcó una versión anterior sin subirlo a Meta", false];
  };
  // Formato de la imagen: Instagram solo publica JPEG; lo demás se convierte al publicar.
  const pasoFormato = async (pieza) => {
    const src = imagen(pieza);
    if (!src) return ["Publicador: formato", "se revisa cuando exista la imagen", null];
    const base = urlPublica(env) || "https://panel.local";
    const bytes = await bytesDeImagen(env, /^https?:/.test(src) ? src : base + src, base).catch(() => null);
    const formato = bytes ? detectarFormato(bytes) : null;
    if (!formato) return ["Publicador: formato", "no se pudo leer la imagen", null];
    if (formato === FORMATO_META) return ["Publicador: formato", "JPEG, sale tal cual", true];
    const nombre = NOMBRE_FORMATO[formato] || formato;
    return ["Publicador: formato", env && env.IMAGES ? `${nombre}: se convierte a JPEG al publicar` : `${nombre}: falta Cloudflare Images para convertirla a JPEG`, !!(env && env.IMAGES)];
  };

  const posts = [];
  // Revisión antes del diseño: el titular y el texto del Redactor no pueden existir ya.
  const existentes = await textosExistentes(env);
  const delGrupo = (g, tipo) => (g.find((t) => t.tipo === tipo) || {}).detalle;
  for (const [tema, g] of grupos) {
    const post = g.find((t) => t.tipo === "publicacion");
    if (!post) continue;
    const pieza = g.find((t) => t.tipo === "pieza_imagen") || {}, copy = g.find((t) => t.tipo === "copy") || {}, seo = g.find((t) => t.tipo === "keyword") || {};
    const ficha = { tema, titular: pieza.detalle, copy: copy.detalle, hashtags: copy.hashtags || [], imagenUrl: imagen(pieza) ? baseUrl + imagen(pieza) : "pendiente", textoEnImagen: pieza.detalle, paleta: [...PALETA_MARCA], hash: post.hash };
    const qa = revisarTema(g.map((t) => (t.tipo === "pieza_imagen" && !t.imagen ? { ...t, imagen: "pendiente" } : t)), publicados);
    const ver = veredictoPublicador(ficha, { publicados });
    const rep = repetidoEnCuenta(ficha, control, "post");
    const otros = [...grupos].filter(([x, gg]) => x !== tema && gg.some((t) => t.tipo === "pieza_imagen")).map(([, gg]) => ({ titular: delGrupo(gg, "pieza_imagen"), copy: delGrupo(gg, "copy") }));
    const existe = post.estado === "publicado" ? null : postRepetido({ titular: pieza.detalle, copy: copy.detalle, hash: post.hash }, { ...existentes, otros });
    const horario = puedePublicar(config, fechasPosts, ahora);
    posts.push({
      clave: "post" + posts.length, id: pieza.id, tema, estado: post.estado, imagen: imagen(pieza), titular: pieza.detalle, copy: copy.detalle, hashtags: copy.hashtags || [], keyword: seo.detalle, caption: construirCaption(ficha),
      prompt: imagen(pieza) ? null : promptPost(pieza, insDis), errorImagen: pieza.errorImagen, motor: pieza.motor,
      pasos: [
        ...[pasoPublicado(post, tema, "post")].filter(Boolean),
        ...(agentesActivos ? [pasoCadena(g, post, "Publicador")] : []),
        ["Guardián: antes del diseño", existe ? `ya existe (${existe}): se quita esta versión y el Redactor escribe una nueva antes de diseñar` : "el titular y el texto del Redactor no existen todavía", !existe],
        pasoDisenador("Diseñador: imagen", pieza),
        ["Redactor: texto", copy.detalle ? "listo" : "falta", !!copy.detalle],
        ["SEO: keyword", seo.detalle || "falta", !!seo.detalle],
        ["Guardián", qa.resumen + (imagen(pieza) ? "" : " (la imagen se revisa cuando exista)"), qa.ok],
        ["Publicador: veredicto", ver.aprobado ? "aprobado" : ver.motivos.map((m) => m.texto).join("; "), ver.aprobado],
        ["Publicador: repetido", rep ? rep.texto : control.posts ? "no está en la cuenta ni salió esta semana" : "no está en el historial (los textos de la cuenta se leen cuando corre el Vigía)", !rep],
        await pasoFormato(pieza),
        ["Publicador: horario y topes", horario.ok ? "podría salir ahora" : horario.motivo, horario.ok],
        agentesActivos
          ? pasoResultado(post, [bloqueoGeneral, pieza.errorImagen && "el Diseñador no generó la imagen", imagen(pieza) && !qa.ok && "el Guardián lo frena", imagen(pieza) && !ver.aprobado && "el Publicador lo rechaza", rep && "es repetido", existe && "ya existe: antes del diseño se reescribe"], horario)
          : ["Sale de verdad", bloqueoGeneral ? "no: " + bloqueoGeneral : "sí, en su ventana", !bloqueoGeneral],
      ],
    });
  }

  const historias = [];
  for (const [tema, g] of grupos) {
    if (!g.some((t) => t.tipo === "publicacion_historia")) continue;
    const pieza = g.find((t) => t.tipo === "pieza_historia") || {};
    const plan = temaDeHistoria(tema) || {};
    const qa = revisarHistoria(g.map((t) => (t.tipo === "pieza_historia" && !t.imagen ? { ...t, imagen: "pendiente" } : t)), publicados);
    const rep = repetidoEnCuenta({ tema: plan.tema || tema }, control, "historia");
    const reglas = { ...config, publicacion: { ...config.publicacion, maxPostsDia: 1, maxPostsSemana: 7, minHorasEntrePosts: 4 } };
    const horario = puedePublicar(reglas, fechasHistorias, ahora);
    const bloqueo = bloqueoGeneral || (pausados.includes("historias") ? "Historias está en pausa" : null);
    const cierre = g.find((t) => t.tipo === "publicacion_historia");
    historias.push({
      clave: "historia" + historias.length, id: pieza.id, tema: plan.tema || tema, estado: (cierre || {}).estado, imagen: imagen(pieza), frase: pieza.detalle,
      encargo: (g.find((t) => t.tipo === "encargo_historia") || {}).detalle, prompt: imagen(pieza) ? null : promptHistoria(pieza, insHistoria), errorImagen: pieza.errorImagen, motor: pieza.motor,
      pasos: [
        ...(agentesActivos ? [pasoCadena(g, cierre, "Publicador")] : []),
        ["Historias: encargo", "listo", true],
        pasoDisenador("Diseñador: pieza 9:16", pieza),
        ["Guardián", qa.resumen + (imagen(pieza) ? "" : " (la imagen se revisa cuando exista)"), qa.ok],
        ["Publicador: repetida", rep ? rep.texto : "no salió esta semana", !rep],
        await pasoFormato(pieza),
        ["Publicador: horario (1 al día)", horario.ok ? "podría salir ahora" : horario.motivo, horario.ok],
        agentesActivos
          ? pasoResultado(cierre, [bloqueo, pieza.errorImagen && "el Diseñador no generó la imagen", imagen(pieza) && !qa.ok && "el Guardián la frena", rep && "es repetida"], horario)
          : ["Sale de verdad", bloqueo ? "no: " + bloqueo : "sí, en su ventana", !bloqueo],
      ],
    });
  }

  let anuncio = null;
  for (const [tema, g] of grupos) {
    if (!g.some((t) => t.tipo === "campana")) continue;
    const pieza = g.find((t) => t.tipo === "pieza_anuncio") || {}, copy = g.find((t) => t.tipo === "copy_anuncio") || {};
    const qa = revisarAnuncio(g.map((t) => (t.tipo === "pieza_anuncio" && !t.imagen ? { ...t, imagen: "pendiente" } : t)), ((TEMAS_SEMANALES.find((x) => PREFIJO_ANUNCIO + x.tema === tema) || {}).anuncio || {}).contexto || []);
    // La revisión del Guardián del anuncio termina en tu aprobación (regla B.1).
    const revision = g.find((t) => t.tipo === "revision_anuncio");
    anuncio = { clave: "anuncio", id: pieza.id, tema, imagen: imagen(pieza), titular: pieza.detalle, texto: copy.detalle, prompt: imagen(pieza) ? null : promptAnuncio(pieza, insAnuncio), errorImagen: pieza.errorImagen, motor: pieza.motor,
      pasos: [
        ...(agentesActivos ? [pasoCadena(g.filter((t) => t.tipo !== "campana"), revision && revision.estado === "esperando_aprobacion" ? { estado: revision.estado } : null, "Publicidad te pide aprobarlo")] : []),
        pasoDisenador("Diseñador: pieza del anuncio", pieza),
        ["Redactor: texto del anuncio", copy.detalle ? "listo" : "falta", !!copy.detalle],
        ["Guardián", qa.resumen + (imagen(pieza) ? "" : " (la imagen se revisa cuando exista)"), qa.ok],
        await pasoFormato(pieza),
        ["Campaña", "espera tu aprobación y se crea EN PAUSA", null],
      ] };
  }

  const d = {
    ok: true, semana: semanaSim, fecha: ahora.toISOString(), pausado: !!e.pausado, vigia: informe, historiasDelPlan,
    posts, historias, anuncio,
    respuestas: simularRespuestas(comentarios, { tope: Math.min(TOPE_COMENTARIOS_DIA, config.interaccion.maxComentariosDia) }),
  };
  if (agentesActivos) {
    // Qué agentes se activaron para la simulación y cómo están en producción.
    d.agentes = AGENTES_SIMULACION.map((id) => ({ id, nombre: nombreAgente(id), enPausa: !!e.pausado || pausadosReales.includes(id) }));
    d.produccionHoy = bloqueoProduccion;
    for (const p of [...posts, ...historias, ...(anuncio ? [anuncio] : [])]) if (!p.imagen && p.prompt && !p.errorImagen) p.imagenPendiente = true;
  }
  return d;
}

// Cada simulación (solo al pulsar el botón) arma la semana siguiente a la
// última simulada con el mismo plan de producción: otros temas, textos,
// historia y anuncio. El Diseñador genera sus imágenes de verdad, una por
// llamada, y quedan 14 días en KV. Los comentarios son de prueba, al azar.
const DIAS_SIMULACION = 14;
let simulacionLocal = null;
const sumarSemanas = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 7 * n); return d.toISOString().slice(0, 10); };
const piezasDeSimulacion = (sim) => [...(sim.posts || []), ...(sim.historias || []), ...(sim.anuncio ? [sim.anuncio] : [])];
export async function leerSimulacion(env) {
  return env && env.CONTROL ? leerKV(env, "simulacion:actual", null) : simulacionLocal;
}
async function guardarSimulacion(env, sim) {
  if (env && env.CONTROL) await env.CONTROL.put("simulacion:actual", JSON.stringify(sim), { expirationTtl: DIAS_SIMULACION * 86400 });
  else simulacionLocal = structuredClone(sim);
}
// La simulación activa, solo para ella, a los agentes que trabajan en una
// semana real (AGENTES_SIMULACION): la cola simulada corre la misma cadena
// que producción y el Vigía lee la cuenta (solo lectura) si su informe es
// viejo. Las pausas reales no se tocan.
async function rehacerSimulacion(env, sim, { ahora = new Date() } = {}) {
  const nueva = await simularProduccion(env, { ahora, trabajos: sim.trabajos, semana: sim.semana, agentesActivos: true });
  return { ...nueva, id: sim.id, numero: sim.numero, fecha: sim.fecha, trabajos: sim.trabajos, respuestas: sim.respuestas, vigiaNota: sim.vigiaNota };
}
export async function nuevaSimulacion(env, { ahora = new Date(), fetchFn = fetch } = {}) {
  const e = getEstado(env);
  const n = Number(await leerKV(env, "simulador:n", simulacionLocal ? simulacionLocal.numero : 0)) + 1;
  const semana = sumarSemanas(e.semana, n);
  const plan = await planNuevo(env, semana, { fetchFn, simulacion: true });
  // Vigía: con token de Meta, revisa la cuenta si su último informe ya no está vigente.
  let vigiaNota = null;
  const informe = await leerKV(env, "vigia:informe", null);
  if (!(informe && ahora - new Date(informe.fecha) < VIGIA_VIGENTE_MS)) {
    if (await tokenMeta(env)) {
      const r = await ejecutarVigia(env, { fetchFn, ahora, forzar: true }).catch((err) => ({ ok: false, error: String((err && err.message) || err) }));
      vigiaNota = r && r.ok ? "el Vigía revisó la cuenta para esta simulación" : "el Vigía no pudo revisar la cuenta: " + ((r && r.error) || "sin respuesta");
    } else vigiaNota = "el Vigía no revisó la cuenta: falta el token de Meta en Conectores";
  }
  const sim = await simularProduccion(env, { ahora, trabajos: plan, semana, comentarios: comentariosAlAzar(), agentesActivos: true });
  sim.id = `${n}-${ahora.getTime().toString(36)}`;
  sim.numero = n;
  sim.trabajos = plan;
  sim.vigiaNota = vigiaNota;
  // Las imágenes de la simulación anterior ya no se usan.
  const anterior = await leerSimulacion(env);
  for (const p of anterior ? piezasDeSimulacion(anterior) : []) {
    const id = String(p.imagen || "").startsWith("/media/sim-") ? decodeURIComponent(p.imagen.slice(7)) : null;
    if (!id) continue;
    if (env && env.CONTROL) await env.CONTROL.delete("imagen:" + id);
    else imagenesLocal.delete(id);
  }
  if (env && env.CONTROL) await env.CONTROL.put("simulador:n", String(n));
  await guardarSimulacion(env, sim);
  return sim;
}
// Genera la imagen de una pieza de la simulación con los mismos motores y
// prompts que producción; después la cadena de agentes vuelve a correr
// (el Guardián la revisa y el Publicador la recibe o no).
export async function imagenSimulacion(env, clave) {
  const sim = await leerSimulacion(env);
  if (!sim) return { ok: false, status: 404, error: "No hay simulación: pulsa «Simular producción»" };
  const p = piezasDeSimulacion(sim).find((x) => x.clave === clave);
  if (!p) return { ok: false, status: 404, error: "esa pieza no está en la simulación" };
  if (!p.imagenPendiente) return { ok: true, pieza: p, simulacion: sim };
  const t = (sim.trabajos || []).find((x) => x.id === p.id);
  if (!t) return { ok: false, status: 409, error: "esta simulación es de una versión anterior: pulsa «Simular producción» de nuevo" };
  const r = await generarConMotores(env, p.prompt, { aspecto: clave.startsWith("historia") ? "9:16" : "4:5", calidad: clave.startsWith("historia") ? "normal" : "pro" });
  if (!r.ok) t.errorImagen = r.error;
  else {
    const id = `sim-${sim.id}-${clave}`;
    await guardarImagen(env, id, r, DIAS_SIMULACION);
    Object.assign(t, { imagen: "media/" + encodeURIComponent(id), motor: r.motor, segundos: r.segundos });
  }
  const nueva = await rehacerSimulacion(env, sim);
  await guardarSimulacion(env, nueva);
  return { ok: true, pieza: piezasDeSimulacion(nueva).find((x) => x.clave === clave), simulacion: nueva };
}

// --- Vigía: cuenta lo publicado y avisa el riesgo de bloqueo ---
const VIGIA_VIGENTE_MS = 2 * 3600e3;
export async function ejecutarVigia(env, { fetchFn = fetch, ahora = new Date(), forzar = false } = {}) {
  if (!forzar && (await agentePausado(env, "vigia"))) return { ok: true, omitido: "Vigía en pausa" };
  const token = await tokenMeta(env);
  if (!token) return { ok: false, error: FALTA_TOKEN };
  const cuenta = await leerCuenta({ token, fetchFn });
  const config = validarConfig((await leerKV(env, "config", null)) || {}).config;
  const reg = await leerKV(env, "comentarios:registro", null);
  const regHoy = reg && reg.fecha === partesFechaSantiago(ahora).fechaISO ? reg : null;
  const respuestasHoy = regHoy ? regHoy.cantidad || 0 : 0;
  const respuestasIguales = regHoy ? maxRepeticiones(regHoy.usos) : 0;
  const informe = { ...evaluarRiesgo(cuenta, config, { respuestasHoy, respuestasIguales, ahora }), posts: cuenta.posts.slice(0, 20).map((m) => ({ id: m.id, fecha: m.timestamp, texto: String(m.caption || "").slice(0, 120), link: m.permalink || null, comentarios: m.comments_count || 0 })) };
  const anterior = await leerKV(env, "vigia:informe", null);
  if (env && env.CONTROL) {
    await env.CONTROL.put("vigia:informe", JSON.stringify(informe));
    await env.CONTROL.put("vigia:captions", JSON.stringify({ fecha: informe.fecha, ok: !cuenta.faltantes.some((f) => f.startsWith("posts")), posts: cuenta.posts.map((m) => ({ id: m.id, caption: m.caption || "", permalink: m.permalink || null })) }));
  }
  // Aviso solo cuando cambia lo que ve: así no llena Errores cada 30 minutos.
  const firma = (i) => (i ? i.nivel + "|" + i.alertas.map((a) => a.texto).join("|") : "");
  if (informe.nivel !== "ok" && firma(informe) !== firma(anterior)) {
    const texto = informe.alertas.map((a) => a.texto).join("; ");
    if (informe.nivel === "riesgo") await registrarError(env, { origen: "vigia", mensaje: "Riesgo de bloqueo: " + texto + ". El Publicador espera hasta que baje." });
    await registrarLog(env, { tipo: "sistema", origen: "vigia", accion: `Vigía: nivel ${informe.nivel} — ${texto}` });
  }
  return { ok: true, informe };
}
// Lo que el Publicador revisa antes de subir: riesgo del Vigía (si es
// reciente) y los textos reales de la cuenta para no repetir.
async function controlAntesDePublicar(env, { token, fetchFn, ahora, soloRiesgo = false }) {
  const informe = await leerKV(env, "vigia:informe", null);
  if (informe && informe.nivel === "riesgo" && ahora - new Date(informe.fecha) < VIGIA_VIGENTE_MS)
    return { espera: { texto: "el Vigía ve riesgo de bloqueo (" + informe.alertas.filter((a) => a.nivel === "riesgo").map((a) => a.texto).join("; ") + "): espera a que baje" } };
  const historial = await leerKV(env, "metricas:historial", []);
  if (soloRiesgo) return { historial };
  try {
    const cuenta = await leerCuenta({ token, fetchFn });
    if (cuenta.faltantes.some((f) => f.startsWith("posts"))) throw new Error(cuenta.faltantes[0]);
    return { posts: cuenta.posts, historial };
  } catch (err) {
    return { espera: { texto: "no se pudo revisar si el post ya está en Instagram (" + String((err && err.message) || err).slice(0, 120) + "): se reintenta en la próxima ronda" } };
  }
}
// Un post o historia está repetido si el mismo tema ya salió en los últimos
// 7 días (historial) o, para posts, si su texto ya está en la cuenta.
function repetidoEnCuenta(f, control, formato) {
  const hace7 = Date.now() - 7 * 864e5;
  // Un carrusel es un post del feed: cuenta igual que un post.
  const familia = (x) => (x === "historia" ? "historia" : "post");
  const previo = (control.historial || []).find((x) => familia(x.formato || "post") === familia(formato) && x.tema === f.tema && !x.noExiste && new Date(x.fechaISO || 0).getTime() > hace7);
  if (previo) return { bloquear: true, texto: `repetido: ${formato === "historia" ? "una historia" : "un post"} de «${f.tema}» ya salió el ${String(previo.fechaISO || "").slice(0, 10)}` };
  if (formato === "post" && control.posts) {
    const igual = yaPublicadoEnCuenta(construirCaption(f), control.posts);
    if (igual) return { bloquear: true, texto: `repetido: ese texto ya está en Instagram${igual.permalink ? " (" + igual.permalink + ")" : ""}` };
  }
  return null;
}

// --- Historias: el Publicador sube las historias listas ---
// Orgánico (regla B.1): no esperan aprobación. Una al día como máximo,
// en los días y el horario de Configuración, y con 4 h desde la anterior.
export async function ejecutarHistorias(env, { ahora = new Date(), fetchFn = fetch, baseUrl = urlPublica(env) } = {}) {
  const e = getEstado(env);
  if (e.pausado || e.inicioFresco) return { ok: true, omitido: e.pausado ? "sistema en pausa" : "inicio fresco" };
  const pausados = await agentesPausados(env);
  if (pausados.includes("publicador") || pausados.includes("historias")) return { ok: true, omitido: "Publicador o Historias en pausa" };
  const almacen = crearAlmacen(env);
  const trabajos = await almacen.listarTrabajos(e.semana);
  const listas = trabajos.filter((t) => t.tipo === "publicacion_historia" && t.estado === "aprobado");
  if (!listas.length) return { ok: true, sinPendientes: true };
  const ig = e.conectores.find((c) => c.id === "instagram");
  const token = ig && ig.desconectado ? null : await tokenMeta(env);
  if (!token) return { ok: false, error: FALTA_TOKEN };
  const cfg = validarConfig((await leerKV(env, "config", null)) || {}).config;
  const reglas = { ...cfg, publicacion: { ...cfg.publicacion, maxPostsDia: 1, maxPostsSemana: 7, minHorasEntrePosts: 4 } };
  const fechas = await leerKV(env, "historias:fechas", []);
  const publicados = await almacen.hashesPublicados();
  let historial = await leerKV(env, "metricas:historial", []);
  const resumen = { publicadas: 0, enEspera: 0, repetidas: 0 };
  const control = await controlAntesDePublicar(env, { token, fetchFn, ahora, soloRiesgo: true });
  for (const t of listas) {
    const motivo = control.espera || repetidoEnCuenta({ ...t, tema: (temaDeHistoria(t.tema) || {}).tema || t.tema }, { historial }, "historia");
    if (motivo) {
      if (motivo.bloquear) {
        await almacen.guardarPublicacion({ ...t, estado: "bloqueado", motivoRechazo: "Bloqueado por el Publicador: " + motivo.texto }, "aprobado");
        resumen.repetidas++;
      } else if (t.esperaIntervalo !== motivo.texto) { await almacen.guardarPublicacion({ ...t, esperaIntervalo: motivo.texto }, "aprobado"); resumen.enEspera++; }
      continue;
    }
    const puerta = puedePublicar(reglas, fechas, ahora);
    if (!puerta.ok) {
      if (t.esperaIntervalo !== puerta.motivo) await almacen.guardarPublicacion({ ...t, esperaIntervalo: puerta.motivo }, "aprobado");
      resumen.enEspera++;
      continue;
    }
    if (publicados.includes(t.hash)) continue;
    const pieza = trabajos.find((x) => x.tema === t.tema && x.tipo === "pieza_historia") || {};
    if (!pieza.imagen) continue;
    const img = await imagenParaMeta(env, { url: baseUrl.replace(/\/$/, "") + "/" + String(pieza.imagen).replace(/^\//, ""), id: t.id, baseUrl });
    if (!img.ok) {
      if (t.esperaIntervalo !== img.error) {
        await almacen.guardarPublicacion({ ...t, esperaIntervalo: img.error }, "aprobado");
        await registrarError(env, { origen: "publicador", mensaje: `La historia «${t.tema}» espera: ${img.error}` });
      }
      resumen.enEspera++;
      continue;
    }
    if (img.convertida) await registrarLog(env, { tipo: "publicacion", origen: "publicador", accion: `Imagen de la historia «${t.tema.replace(PREFIJO_HISTORIA, "")}» convertida de ${img.convertida} a JPEG para Instagram`, detalle: { trabajo: t.id } });
    try {
      const r = await publicarHistoriaEnMeta({ imagenUrl: img.url }, { token, fetchFn });
      const guardado = { ...t, estado: "publicado", publicacionId: r.id, link: r.link, publicadoEn: ahora.toISOString() };
      delete guardado.esperaIntervalo;
      await almacen.guardarPublicacion(guardado, "aprobado");
      fechas.push(ahora.toISOString());
      const temaPlan = temaDeHistoria(t.tema) || {};
      historial = registrarEnHistorial(historial, { trabajoId: t.id, fechaISO: guardado.publicadoEn, tema: temaPlan.tema || t.tema, eje: temaPlan.eje || "", formato: "historia", mediaId: r.id, link: null, linkFacebook: null, metricas: null });
      await registrarLog(env, { tipo: "publicacion", origen: "publicador", accion: `Historia publicada en Instagram: «${t.tema.replace(PREFIJO_HISTORIA, "")}»`, detalle: { trabajo: t.id, instagram: r.link, publicadoEn: guardado.publicadoEn } });
      await limpiarImagenesPost(env, almacen, guardado);
      resumen.publicadas++;
    } catch (err) {
      await registrarError(env, { origen: "publicador", mensaje: `No se pudo publicar la historia «${t.tema}»: ${String((err && err.message) || err)}` });
    }
  }
  if (env && env.CONTROL) {
    await env.CONTROL.put("historias:fechas", JSON.stringify(fechas.slice(-50)));
    if (resumen.publicadas) await env.CONTROL.put("metricas:historial", JSON.stringify(historial));
  }
  e.trabajos = await almacen.listarTrabajos(e.semana);
  return { ok: true, resumen };
}

// --- Prospector: búsqueda real en Google Maps ---
export async function ejecutarProspeccion(env, { fetchFn = fetch } = {}) {
  const clave = await claveConector(env, "google-maps");
  if (!clave) return { ok: false, error: "falta la API de Google Maps (Places) en Conectores" };
  const e = getEstado(env);
  let fichas;
  try {
    fichas = await buscarProspectos({ clave, fetchFn, fechaISO: e.semana });
  } catch (err) {
    await registrarError(env, { origen: "prospector", mensaje: "La búsqueda de clientes falló: " + String((err && err.message) || err) });
    return { ok: false, error: String((err && err.message) || err) };
  }
  fichas = fusionarProspectos(await leerKV(env, "prospectos", []), fichas);
  if (env && env.CONTROL) await env.CONTROL.put("prospectos", JSON.stringify(fichas));
  e.prospectos = fichas;
  e.seguimientosPendientes = seguimientosPendientes(fichas);
  // Los trabajos de la semana de Crecimiento y Prospector quedan listos para revisar.
  const almacen = crearAlmacen(env);
  const resumen = `${fichas.length} negocios encontrados en Google Maps, con la oferta para cada uno: revísalos en Analíticas → Captación.`;
  const cambios = (await almacen.listarTrabajos(e.semana))
    .filter((t) => ["recoleccion_prospectos", "analisis_prospectos"].includes(t.tipo) && ["en_cola", "trabajando", "bloqueado"].includes(t.estado))
    .map((t) => ({ ...t, estado: "esperando_aprobacion", desde: t.estado, detalle: resumen, motivoRechazo: undefined }));
  if (cambios.length) await almacen.actualizarEstados(cambios);
  return { ok: true, cantidad: fichas.length };
}

// --- Interacción: responde comentarios con textos fijos revisados ---
export async function ejecutarComentarios(env, { fetchFn = fetch } = {}) {
  const e = getEstado(env);
  if (e.pausado || e.inicioFresco) return { ok: true, omitido: "en pausa o inicio fresco" };
  if (await agentePausado(env, "interaccion")) return { ok: true, omitido: "Interacción en pausa" };
  const token = await tokenMeta(env);
  if (!token) return { ok: false, error: "sin token de Meta" };
  try {
    const propios = await leerMediaPropios({ token, fetchFn, limite: 10 });
    const historial = await leerKV(env, "metricas:historial", []);
    const borradas = new Set(historial.filter((x) => x.noExiste || x.formato === "historia").map((x) => x.mediaId));
    const mediaIds = [...new Set([...propios.map((m) => m.id), ...historial.map((x) => x.mediaId).filter(Boolean)])].filter((id) => !borradas.has(id));
    if (!mediaIds.length) return { ok: true, sinMedios: true };
    const { resumen, registro, respondidos } = await procesarComentarios({
      token, fetchFn, mediaIds,
      respondidos: await leerKV(env, "comentarios:respondidos", []),
      registro: await leerKV(env, "comentarios:registro", null),
      fechaHoy: partesFechaSantiago(new Date()).fechaISO,
      // El tope de «Comentarios por día» de Configuración, sin pasar el tope fijo.
      tope: Math.min(TOPE_COMENTARIOS_DIA, validarConfig((await leerKV(env, "config", null)) || {}).config.interaccion.maxComentariosDia),
    });
    if (env && env.CONTROL) {
      await env.CONTROL.put("comentarios:registro", JSON.stringify(registro));
      await env.CONTROL.put("comentarios:respondidos", JSON.stringify(respondidos));
      // Las publicaciones borradas de Instagram quedan marcadas y no se piden más.
      if (resumen.noExisten.length) await env.CONTROL.put("metricas:historial", JSON.stringify(historial.map((x) => (resumen.noExisten.includes(x.mediaId) ? { ...x, noExiste: true } : x))));
    }
    if (resumen.noExisten.length) await registrarLog(env, { tipo: "sistema", origen: "interaccion", accion: `Publicaciones que ya no existen en Instagram (no se leen más sus comentarios): ${resumen.noExisten.join(", ")}` });
    for (const m of resumen.errores) await registrarError(env, { origen: "interaccion", mensaje: m });
    return { ok: true, resumen };
  } catch (err) {
    await registrarError(env, { origen: "interaccion", mensaje: "La respuesta de comentarios falló: " + String((err && err.message) || err) });
    return { ok: false, error: String((err && err.message) || err) };
  }
}

// --- Métricas: mide las publicaciones reales del historial ---
// Archivo de imágenes (cada 3 días): ver worker/src/archivo.js.
export async function ejecutarArchivo(env, { fetchFn = fetch, ahora = new Date(), forzar = false } = {}) {
  const almacen = crearAlmacen(env);
  const r = await archivarImagenes(env, {
    token: await claveConector(env, "github"),
    listarTrabajos: (semana) => almacen.listarTrabajos(semana),
    quitarImagenes: (ids) => almacen.quitarImagenes(ids),
    fetchFn, ahora, forzar,
  });
  if (r.omitido) return r;
  if (r.archivadas.length || r.fallidas.length) {
    await registrarLog(env, { tipo: "sistema", origen: "archivo", accion: `Archivo de imágenes: ${r.archivadas.length} guardadas en GitHub y borradas de Cloudflare, ${r.enUso.length} siguen en uso`, detalle: { repo: r.repo, rama: r.rama, archivadas: r.archivadas, fallidas: r.fallidas } });
  }
  if (r.fallidas.length) {
    await registrarError(env, { origen: "archivo", mensaje: `No se pudieron archivar ${r.fallidas.length} imágenes en GitHub (siguen en Cloudflare)`, detalle: r.fallidas.slice(0, 5).map((f) => f.id + ": " + f.error).join(" · ") });
  }
  return r;
}

export async function ejecutarMetricas(env, { fetchFn = fetch } = {}) {
  if (await agentePausado(env, "metricas")) return { ok: true, omitido: "Métricas en pausa" };
  const historial = await leerKV(env, "metricas:historial", []);
  if (!historial.length) return { ok: true, sinHistorial: true };
  const token = await tokenMeta(env);
  if (!token) return { ok: false, error: "sin token de Meta" };
  const mediciones = await leerMetricasDePublicaciones(historial, { token, fetchFn });
  const nuevo = actualizarHistorial(historial, mediciones);
  if (env && env.CONTROL) await env.CONTROL.put("metricas:historial", JSON.stringify(nuevo));
  return { ok: true, medidas: Object.keys(mediciones).length };
}

// Guarda en el almacén la decisión que ya validó cola.js.
async function decidirYGuardar(env, id, r, motivo = "") {
  if (!r.ok) return json(r, 400);
  const almacen = crearAlmacen(env);
  const g = await almacen.decidir(r.trabajo, motivo);
  if (!g.ok) return json(g, 409);
  return json(r);
}

// Trabajo en segundo plano: en Cloudflare sigue después de responder
// (waitUntil); sin ctx (tests, servidor local) se espera ahí mismo.
function tareaDeFondo(ctx, env, promesa) {
  const p = promesa.catch((err) => registrarError(env, { origen: "gemini", mensaje: String((err && err.message) || err), detalle: err && err.stack }));
  if (ctx && ctx.waitUntil) return void ctx.waitUntil(p);
  return p;
}

function json(datos, status = 200) {
  return new Response(JSON.stringify(datos), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

// Inicio de sesión del panel (pedido de Carlos, 2026-12-03): usuario y
// clave viven como secretos del Worker (USUARIO_PANEL / CLAVE_PANEL).
// La cookie de sesión es un hash de esas credenciales: no guarda la
// clave y deja de valer si las credenciales cambian. Sin secretos
// configurados (desarrollo local), el panel queda abierto.
async function tokenSesion(env) {
  const datos = new TextEncoder().encode((env.USUARIO_PANEL || "") + ":" + (env.CLAVE_PANEL || "") + ":solvatek-panel");
  const hash = await crypto.subtle.digest("SHA-256", datos);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sesionValida(request, env, token) {
  if (!env || !env.USUARIO_PANEL || !env.CLAVE_PANEL) return true;
  const cookie = request.headers.get("cookie") || "";
  return cookie.split(";").map((s) => s.trim()).includes("sesion=" + token);
}

const worker = {
  // Toda petición pasa por aquí: si algo revienta, queda en la pestaña
  // Errores y el panel recibe un 500 claro en vez de una caída muda.
  async fetch(request, env, ctx) {
    const ruta = new URL(request.url).pathname;
    // Log: toda modificación pedida al Worker (POST a /api/*) queda
    // registrada con su resultado; las claves y tokens se ocultan.
    const alLog = request.method === "POST" && ruta.startsWith("/api/") && !SIN_LOG.has(ruta);
    let cuerpo = null;
    if (alLog && ruta !== "/api/web/contacto") { try { cuerpo = await request.clone().text(); } catch {} }
    let resp;
    try {
      resp = await worker.atender(request, env, ctx);
    } catch (err) {
      await registrarError(env, { origen: "servidor", mensaje: String((err && err.message) || err), detalle: err && err.stack, ruta: request.method + " " + ruta });
      resp = json({ ok: false, error: "error interno: quedó registrado en la pestaña Errores" }, 500);
    }
    if (alLog) {
      let peticion = null;
      try { peticion = cuerpo ? JSON.parse(cuerpo) : null; } catch { peticion = cuerpo; }
      let error = null;
      if (resp.status >= 400) { try { error = (await resp.clone().json()).error || null; } catch {} }
      const sesion = ruta === "/api/login" || ruta === "/api/logout";
      await registrarLog(env, {
        tipo: sesion ? "sesion" : "cambio",
        origen: ruta === "/api/web/contacto" ? "sitio web" : "panel",
        accion: (ACCIONES_PANEL[ruta] || "Acción " + ruta) + (resp.status >= 400 ? " — no se aplicó" : ""),
        detalle: { ruta, peticion, ...(error ? { error } : {}) },
        estado: resp.status,
      });
    }
    return resp;
  },

  async atender(request, env, ctx) {
    const url = new URL(request.url);
    const ruta = url.pathname;

    const token = await tokenSesion(env);
    if (ruta === "/api/login" && request.method === "POST") {
      const { usuario, clave } = await request.json();
      if (env.USUARIO_PANEL && usuario === env.USUARIO_PANEL && clave === env.CLAVE_PANEL) {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "set-cookie": `sesion=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${7 * 24 * 3600}`,
          },
        });
      }
      return json({ ok: false, error: "Usuario o clave incorrectos" }, 401);
    }
    if (ruta === "/api/logout" && request.method === "POST") {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "set-cookie": "sesion=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0",
        },
      });
    }
    // Imágenes de las piezas: públicas, porque Meta las descarga al publicar.
    // «/api/imagen/<id>» es la ruta de la versión anterior (piezas de la
    // semana del 2026-11-30 la tienen guardada en la cola).
    const media = ruta.match(/^\/(?:media|api\/imagen)\/([^/]+)$/);
    if (media && request.method === "GET") {
      const id = decodeURIComponent(media[1]);
      const d = id.includes("..") ? null : await leerImagen(env, id);
      if (!d) return new Response("imagen no encontrada (se borra tras publicar o a los 30 días)", { status: 404 });
      const bytes = deBase64(d.data);
      return new Response(bytes, { headers: { "content-type": detectarFormato(bytes) || d.mime || "image/png", "cache-control": "public, max-age=86400" } });
    }
    // Sitio solvatek.cl: visitas (solo Chile) y mensajes del formulario.
    if (ruta === "/api/web/visita" && request.method === "POST") {
      if (env.CONTROL) {
        try {
          const d = JSON.parse(await request.text());
          const pais = (request.cf && request.cf.country) || d.pais || null;
          const registro = registrarVisita(await leerKV(env, "web:visitas", null) || registroVisitasVacio(), {
            fecha: new Date(), origen: clasificarOrigen({ url: d.url || "", referrer: d.referrer || "" }), url: d.url || "", pais,
          });
          await env.CONTROL.put("web:visitas", JSON.stringify(registro));
        } catch {}
      }
      return new Response(null, { status: 204 });
    }
    if (ruta === "/api/web/contacto" && request.method === "POST") {
      // El formulario del sitio firma con WEBHOOK_WEB_SECRET (no es una API:
      // es la contraseña compartida entre solvatek.cl y este Worker).
      if (env.WEBHOOK_WEB_SECRET && request.headers.get("x-webhook-secret") !== env.WEBHOOK_WEB_SECRET) return json({ ok: false, error: "secreto inválido" }, 401);
      const d = await request.json().catch(() => null);
      const v = validarContacto(d || {});
      if (!v.ok) return json({ ok: false, error: v.error }, 400);
      if (!env.CONTROL) return json({ ok: false, error: "sin KV de control" }, 500);
      const previos = await leerKV(env, "contactos_web", []);
      previos.unshift({ ...v.contacto, fecha: new Date().toISOString(), pais: (d && d.pais) || (request.cf && request.cf.country) || null });
      if (previos.length > 200) previos.length = 200;
      await env.CONTROL.put("contactos_web", JSON.stringify(previos));
      return json({ ok: true });
    }

    if (ruta.startsWith("/api/") && !sesionValida(request, env, token)) {
      return json({ ok: false, error: "Inicia sesión para usar el panel" }, 401);
    }

    if (ruta.startsWith("/api/")) await cargarControl(env);
    if (ruta === "/api/archivo/imagenes" && request.method === "POST") {
      return json(await ejecutarArchivo(env, { forzar: true }));
    }
    if (ruta === "/api/verificar" && request.method === "POST") {
      return json({ ok: true, resultados: await verificarApis(env) });
    }
    if (ruta === "/api/estado") {
      // El Diseñador atiende el encargo de Publicidad en segundo plano: la
      // generación tarda y no debe frenar el panel.
      const e = getEstado(env);
      if (!e.pausado && !e.inicioFresco && e.trabajos.some((t) => (t.tipo === "pieza_anuncio" || t.tipo === "pieza_imagen") && t.estado === "trabajando" && !t.imagen)) {
        await tareaDeFondo(ctx, env, crearPiezasPendientes(env, e.semana, { max: 1 }));
        if (!ctx) e.trabajos = await crearAlmacen(env).listarTrabajos(e.semana);
      }
      return json({ ...getEstado(env), proximaPublicacion: await proximaPublicacion(env) });
    }
    if (ruta === "/api/prospectar" && request.method === "POST") {
      // Siempre 200: el panel muestra el motivo si falta la API.
      return json(await ejecutarProspeccion(env));
    }
    if (ruta === "/api/prospecto/estado" && request.method === "POST") {
      const { placeId, estadoCRM } = await request.json();
      const prospectos = await leerKV(env, "prospectos", []);
      const r = fijarEstadoProspecto(prospectos, placeId, estadoCRM);
      if (!r.ok) return json(r, 400);
      if (env.CONTROL) await env.CONTROL.put("prospectos", JSON.stringify(prospectos));
      return json({ ok: true, prospecto: r.prospecto });
    }
    if (ruta === "/api/aprobaciones/cargar" && request.method === "POST") {
      // Tarda (genera imágenes): corre en segundo plano y queda en el Log.
      if (!(await bloqueo(env, "cargando-aprobaciones", 900))) return json({ ok: false, error: "ya se están cargando: espera unos minutos" }, 409);
      const e = getEstado(env);
      const tarea = cargarEnAprobacion(env, e.semana).finally(() => soltar(env, "cargando-aprobaciones"));
      if (ctx && ctx.waitUntil) { await tareaDeFondo(ctx, env, tarea); return json({ ok: true, enCurso: true }); }
      const r = await tarea;
      e.trabajos = await crearAlmacen(env).listarTrabajos(e.semana);
      return json(r);
    }
    if (ruta === "/api/trabajos") return json(getEstado(env).trabajos);
    if (ruta === "/api/aprobaciones") {
      return json(getEstado(env).trabajos.filter((t) => t.estado === "esperando_aprobacion"));
    }
    if (ruta === "/api/pausa" && request.method === "POST") {
      const { pausar } = await request.json();
      const e = getEstado(env);
      // Al reanudar desde un inicio fresco, recién ahí nace el trabajo:
      // se genera el plan semanal completo en ese momento.
      if (!pausar && e.inicioFresco) {
        const almacen = crearAlmacen(env);
        await almacen.guardarTrabajos(await planNuevo(env, e.semana));
        e.trabajos = await almacen.listarTrabajos(e.semana);
        e.inicioFresco = false;
        if (env.CONTROL) await env.CONTROL.delete("inicio_fresco");
      }
      fijarPausa(e, pausar);
      await guardarPausa(env);
      return json({ ok: true, pausado: e.pausado });
    }
    if (ruta === "/api/reiniciar" && request.method === "POST") {
      // Inicio fresco (pedido de Carlos): cola vacía y todo en cero,
      // sistema pausado. Las claves asignadas NO se tocan: ni los
      // secretos del Worker ni las APIs guardadas en KV, y los
      // conectores quedan como están.
      const e = getEstado(env);
      await crearAlmacen(env).vaciarCola();
      e.trabajos = [];
      e.publicados = [];
      e.inicioFresco = true;
      if (env.CONTROL) await env.CONTROL.put("inicio_fresco", "1");
      fijarPausa(e, true);
      await guardarPausa(env);
      return json({ ok: true, pausado: true, trabajos: 0, inicioFresco: true });
    }
    if (ruta === "/api/conector" && request.method === "POST") {
      const { id, accion } = await request.json();
      const r = fijarConector(getEstado(env), id, accion === "reconectar");
      if (r.ok) await guardarDesconectados(env);
      return json(r, r.ok ? 200 : 400);
    }
    if (ruta === "/api/conector/clave" && request.method === "POST") {
      // Agregar o quitar la API de un conector desde el panel. El valor se
      // guarda en KV y nunca se devuelve; guardar una API reconecta el
      // conector si estaba desconectado.
      const { id, accion, clave } = await request.json();
      const e = getEstado(env);
      const c = e.conectores.find((x) => x.id === id);
      if (!c) return json({ ok: false, error: "conector no encontrado" }, 404);
      if (!env.CONTROL) return json({ ok: false, error: "guardar APIs solo está disponible en el panel en línea" }, 400);
      const valor = (clave || "").trim();
      if (accion !== "borrar") {
        if (valor.length < 8) return json({ ok: false, error: "la API pegada es demasiado corta" }, 400);
        if (/\s/.test(valor)) return json({ ok: false, error: "la API pegada tiene espacios o saltos de línea: cópiala de nuevo" }, 400);
      }
      if (accion === "borrar") {
        await env.CONTROL.delete("clave:" + id);
        c.claveGuardada = false;
        delete c.finClave;
        if (c.estado === "clave_guardada") c.estado = "por_conectar";
        return json({ ok: true, id, claveGuardada: false });
      }
      await env.CONTROL.put("clave:" + id, valor);
      c.claveGuardada = true;
      c.finClave = fin(valor);
      if (c.desconectado) {
        fijarConector(e, id, true);
        await guardarDesconectados(env);
      }
      return json({ ok: true, id, claveGuardada: true });
    }
    if (ruta === "/api/aprobar" && request.method === "POST") {
      if (getEstado(env).pausado) return json({ ok: false, error: "Sistema en pausa: reanúdalo para aprobar" }, 423);
      const { id } = await request.json();
      const igOff = getEstado(env).conectores.find((c) => c.id === "instagram");
      const esPost = (getEstado(env).trabajos.find((t) => t.id === id) || {}).tipo === "publicacion";
      if (esPost && igOff && igOff.desconectado) return json({ ok: false, error: "Instagram está desconectado: reconéctalo para publicar" }, 423);
      const r = aprobar(getEstado(env), id);
      const resp = await decidirYGuardar(env, id, r);
      if (!(r.ok && esPost && resp.status === 200)) return resp;
      const pub = await ejecutarPublicacion(env, { soloId: id, baseUrl: urlPublica(env) });
      return json({ ...r, publicacion: pub });
    }
    if (ruta === "/api/rechazar" && request.method === "POST") {
      if (getEstado(env).pausado) return json({ ok: false, error: "Sistema en pausa: reanúdalo para rechazar" }, 423);
      const { id, motivo } = await request.json();
      return decidirYGuardar(env, id, rechazar(getEstado(env), id, motivo || ""), motivo);
    }
    if (ruta === "/api/trabajos/borrar" && request.method === "POST") {
      // Borra trabajos de la cola. El registro de publicaciones (anti-
      // duplicados) y el historial de aprobaciones se conservan.
      const { ids } = await request.json();
      if (!Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every((x) => typeof x === "string"))
        return json({ ok: false, error: "indica entre 1 y 200 trabajos a borrar" }, 400);
      const e = getEstado(env);
      const existentes = new Set(e.trabajos.map((t) => t.id));
      const validos = ids.filter((id) => existentes.has(id));
      if (!validos.length) return json({ ok: false, error: "esos trabajos no están en la cola de esta semana" }, 404);
      await marcarSembrada(env, e.semana); // que el plan no se vuelva a sembrar solo
      await crearAlmacen(env).borrarTrabajos(validos);
      e.trabajos = e.trabajos.filter((t) => !validos.includes(t.id));
      return json({ ok: true, borrados: validos.length });
    }
    // Descargar todo el log (zip en el panel) y recién después borrarlo.
    if (ruta === "/api/log/exportar" && request.method === "GET") return json({ ok: true, ...(await exportarLog(env)) });
    if (ruta === "/api/log/borrar" && request.method === "POST") {
      const { hastaId } = await request.json().catch(() => ({}));
      if (!Number.isInteger(hastaId) || hastaId < 1) return json({ ok: false, error: "primero descarga el log: falta hastaId" }, 400);
      return json({ ok: true, borrados: await borrarLog(env, hastaId) });
    }
    if (ruta === "/api/log" && request.method === "GET") {
      return json({ ok: true, registros: await listarLog(env, { tipo: url.searchParams.get("tipo"), limite: url.searchParams.get("limite") }) });
    }
    if (ruta === "/api/errores" && request.method === "GET") {
      return json(await listarErrores(env, 200));
    }
    if (ruta === "/api/errores" && request.method === "POST") {
      // Errores que ve el panel en el navegador (JS o llamadas fallidas).
      const d = await request.json().catch(() => ({}));
      if (!d || typeof d.mensaje !== "string") return json({ ok: false, error: "falta el mensaje" }, 400);
      await registrarError(env, { origen: "panel", mensaje: d.mensaje, detalle: d.detalle, ruta: d.ruta });
      return json({ ok: true });
    }
    if (ruta === "/api/errores/borrar" && request.method === "POST") {
      await borrarErrores(env);
      return json({ ok: true });
    }
    if (ruta === "/api/analiticas") {
      // Detalle para Analíticas: trabajos por agente, publicaciones,
      // historial de aprobaciones y estado de la captación de clientes.
      const e = getEstado(env);
      const porAgente = e.agentes.map((a) => {
        const suyos = e.trabajos.filter((t) => t.agente === a.id);
        const porEstado = {};
        for (const t of suyos) porEstado[t.estado] = (porEstado[t.estado] || 0) + 1;
        return { id: a.id, nombre: a.nombre, rol: a.rol, total: suyos.length, porEstado };
      });
      const { publicaciones, aprobaciones } = await crearAlmacen(env).historial(50);
      const maps = e.conectores.find((c) => c.id === "google-maps") || {};
      const captacion = {
        busquedaActiva: maps.estado === "conectado" && !maps.desconectado,
        estadoConector: maps.desconectado ? "desconectado" : maps.estado || "por_conectar",
        trabajos: e.trabajos.filter((t) => ["recoleccion_prospectos", "analisis_prospectos"].includes(t.tipo)),
        prospectos: [], // se llena cuando la búsqueda en Google Maps esté activa
      };
      // Publicaciones reales con su link (historial de Métricas).
      const reales = (await leerKV(env, "metricas:historial", [])).slice(-50).reverse().map((x) => ({
        tema: x.tema, fechaISO: x.fechaISO || null, formato: x.formato || "post",
        link: esLinkDePost(x.link) ? x.link : null, linkFacebook: x.linkFacebook || null, noExiste: !!x.noExiste,
        alcance: x.metricas ? x.metricas.alcance : null, interacciones: x.metricas ? x.metricas.interacciones : null,
      }));
      return json({ semana: e.semana, porAgente, publicaciones, aprobaciones, captacion, reales });
    }
    if (ruta === "/api/gemini/probar-imagen" && request.method === "POST") {
      // Genera una imagen de prueba con la API pegada en Conectores. Tiene
      // costo por imagen: una prueba por minuto como máximo.
      const clave = env.CONTROL ? await env.CONTROL.get("clave:gemini") : null;
      if (!clave) return json({ ok: false, error: "Primero pega la API de Gemini en Conectores" }, 400);
      const g = getEstado(env).conectores.find((c) => c.id === "gemini");
      if (g && g.desconectado) return json({ ok: false, error: "Gemini está desconectado: conéctalo en Conectores" }, 423);
      const ocupado = env.CONTROL ? (await env.CONTROL.get("prueba-imagen")) === "1" : Date.now() - ultimaPruebaLocal < 60000;
      if (ocupado) return json({ ok: false, error: "Espera un minuto entre pruebas de imagen (cada imagen tiene costo)" }, 429);
      if (env.CONTROL) await env.CONTROL.put("prueba-imagen", "1", { expirationTtl: 60 });
      else ultimaPruebaLocal = Date.now();
      const d = await request.json().catch(() => ({}));
      const prompt = String((d && d.prompt) || "").trim().slice(0, 3000) || PROMPT_PRUEBA_IMAGEN;
      let r;
      try {
        r = await generarImagenPrueba(clave, prompt);
      } catch (err) {
        r = { ok: false, error: "Sin respuesta de Gemini (red o tiempo agotado): " + String((err && err.message) || err) };
      }
      if (!r.ok) {
        await registrarError(env, { origen: "gemini", mensaje: "Prueba de imagen fallida", detalle: r.error, ruta: "POST /api/gemini/probar-imagen" });
        return json(r, 502);
      }
      return json(r);
    }
    // Pausar o reanudar un agente (los demás siguen trabajando).
    if (ruta === "/api/agente/pausa" && request.method === "POST") {
      const { id, pausar } = await request.json();
      const e = getEstado(env);
      if (!e.agentes.some((a) => a.id === id)) return json({ ok: false, error: "agente desconocido" }, 400);
      const lista = new Set(await agentesPausados(env));
      if (pausar) lista.add(id); else lista.delete(id);
      e.agentesPausados = [...lista];
      if (env.CONTROL) await env.CONTROL.put("agentes_pausados", JSON.stringify(e.agentesPausados));
      // Al reanudar, su trabajo retoma de inmediato.
      if (!pausar && !e.pausado && !e.inicioFresco) await avanzarYGuardar(crearAlmacen(env), e.semana, env);
      e.trabajos = await crearAlmacen(env).listarTrabajos(e.semana);
      return json({ ok: true, id, pausado: !!pausar, pausados: e.agentesPausados });
    }
    if (ruta === "/api/agente/reiniciar" && request.method === "POST") {
      // Limpia el trabajo de un agente en la semana y lo pone a empezar de
      // nuevo desde el plan. Lo ya publicado (y sus piezas) no se toca;
      // el historial de aprobaciones se conserva.
      const { id } = await request.json();
      const e = getEstado(env);
      if (!e.agentes.some((a) => a.id === id)) return json({ ok: false, error: "agente no encontrado" }, 404);
      const almacen = crearAlmacen(env);
      const actuales = await almacen.listarTrabajos(e.semana);
      // Los mismos temas que ya tiene la semana, para que los ids calcen.
      const temasSemana = [...new Set(actuales.filter((t) => t.tipo === "publicacion").map((t) => t.tema))];
      const plan = crearPlanSemanal(e.semana, { temasGanadores: temasSemana }).map((t, i) => ({ ...t, orden: i }));
      const suyos = plan.filter((t) => t.agente === id);
      if (!suyos.length) return json({ ok: false, error: "este agente no tiene trabajo en el plan de la semana" }, 400);
      // Lo publicado no se rehace: ni el post ni las piezas que lo formaron.
      const cierre = (t) => t.tipo === "publicacion" || t.tipo === "campana";
      const temasPublicados = new Set(actuales.filter((t) => t.tipo === "publicacion" && t.estado === "publicado").map((t) => t.tema));
      const publicado = new Set(actuales.filter((t) => t.estado === "publicado" || (t.tipo !== "publicacion" && temasPublicados.has(t.tema))).map((t) => t.id));
      const nuevos = suyos.filter((t) => !publicado.has(t.id));
      // Si se rehace una pieza, su post vuelve a esperar que la apruebes.
      const temas = new Set(nuevos.filter((t) => !cierre(t)).map((t) => t.tema));
      const posts = actuales.filter((t) => cierre(t) && temas.has(t.tema) && ["esperando_aprobacion", "aprobado", "bloqueado", "rechazado"].includes(t.estado))
        .map((t) => plan.find((p) => p.id === t.id)).filter(Boolean);
      await almacen.guardarTrabajos([...nuevos, ...posts], { reemplazar: true });
      for (const t of nuevos) {
        if (env.CONTROL) await env.CONTROL.delete("imagen:" + t.id);
        else imagenesLocal.delete(t.id);
        await soltar(env, "generando:" + t.id);
        await marcarReintento(env, t.id, 0);
      }
      if (!e.pausado) {
        await avanzarYGuardar(almacen, e.semana, env);
        await tareaDeFondo(ctx, env, crearPiezasPendientes(env, e.semana, { max: 1 }));
      }
      e.trabajos = await almacen.listarTrabajos(e.semana);
      return json({ ok: true, reiniciados: nuevos.length, postsVueltos: posts.length, conservados: suyos.length - nuevos.length, pausado: e.pausado });
    }
    // Pestaña Agentes: prompt de instrucción de cada uno, el prompt real
    // que envía (si genera algo) y tus instrucciones guardadas.
    if (ruta === "/api/agentes/prompts" && request.method === "GET") {
      const e = getEstado(env);
      const nombres = Object.fromEntries(e.agentes.map((a) => [a.id, a.nombre]));
      const insDis = await leerInstrucciones(env, "disenador");
      const insPub = await leerInstrucciones(env, "publicidad");
      const tema = TEMAS_SEMANALES[0];
      const ad = temaAnuncio(e.semana);
      const real = {
        disenador: promptPost({ detalle: tema.titular, tema: tema.tema }, insDis),
        publicidad: promptAnuncio({ tema: PREFIJO_ANUNCIO + ad.tema, semana: e.semana }, [insDis, insPub].filter(Boolean).join(" ")),
      };
      const pausados = await agentesPausados(env);
      const agentes = [];
      for (const a of e.agentes) agentes.push({
        id: a.id, nombre: a.nombre, zona: a.zona, rol: a.rol, estado: a.estado, pausado: pausados.includes(a.id), deshabilitado: !!a.deshabilitado,
        promptBase: promptBaseAgente(a, nombres),
        ...(await leerPrompts(env, a.id).then((d) => ({ versiones: d.versiones, promptActivo: d.activo }))),
        promptReal: real[a.id] || null,
        instrucciones: await leerInstrucciones(env, a.id),
        seAplica: APLICA_HOY[a.id] || NO_APLICA_HOY,
      });
      return json({ ok: true, agentes, maxInstrucciones: MAX_INSTRUCCIONES, maxPrompt: MAX_PROMPT, maxVersiones: MAX_VERSIONES_PROMPT });
    }
    // Prompts de la pestaña Agentes: guardar uno nuevo (queda guardado, sin
    // activarse), elegir cuál se usa y borrar los que no están en uso.
    if (ruta.startsWith("/api/agente/prompt") && request.method === "POST") {
      const cuerpo = await request.json();
      const e = getEstado(env);
      const a = e.agentes.find((x) => x.id === cuerpo.id);
      if (!a) return json({ ok: false, error: "agente desconocido" }, 400);
      const d = await leerPrompts(env, a.id);
      if (ruta === "/api/agente/prompt") {
        const texto = String(cuerpo.texto || "").trim();
        if (!texto) return json({ ok: false, error: "el prompt está vacío" }, 400);
        if (texto.length > MAX_PROMPT) return json({ ok: false, error: `máximo ${MAX_PROMPT} caracteres` }, 400);
        const original = promptBaseAgente(a, Object.fromEntries(e.agentes.map((x) => [x.id, x.nombre])));
        if (texto === original.trim()) return json({ ok: false, error: "es igual al prompt original" }, 400);
        const igual = d.versiones.find((v) => v.texto === texto);
        if (igual) return json({ ok: false, error: `ya está guardado como «${igual.nombre}»` }, 400);
        if (d.versiones.length >= MAX_VERSIONES_PROMPT) return json({ ok: false, error: `máximo ${MAX_VERSIONES_PROMPT} prompts guardados: borra uno que no uses` }, 400);
        const nombre = String(cuerpo.nombre || "").trim().slice(0, 60) || "Prompt " + (d.versiones.length + 1);
        const version = { id: "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nombre, texto, creado: new Date().toISOString() };
        d.versiones.push(version);
        if (cuerpo.usar === true) d.activo = version.id;
        await guardarPrompts(env, a.id, d);
        return json({ ok: true, id: a.id, version: version.id, activo: d.activo });
      }
      const v = cuerpo.version;
      const existe = v === "original" || d.versiones.some((x) => x.id === v);
      if (!existe) return json({ ok: false, error: "ese prompt no existe" }, 400);
      if (ruta === "/api/agente/prompt/editar") {
        if (v === "original") return json({ ok: false, error: "el prompt original no se edita: escribe uno nuevo a partir de él" }, 400);
        const texto = String(cuerpo.texto || "").trim();
        if (!texto) return json({ ok: false, error: "el prompt está vacío" }, 400);
        if (texto.length > MAX_PROMPT) return json({ ok: false, error: `máximo ${MAX_PROMPT} caracteres` }, 400);
        if (texto === promptBaseAgente(a, Object.fromEntries(e.agentes.map((x) => [x.id, x.nombre]))).trim()) return json({ ok: false, error: "es igual al prompt original" }, 400);
        const igual = d.versiones.find((x) => x.id !== v && x.texto === texto);
        if (igual) return json({ ok: false, error: `ya está guardado como «${igual.nombre}»` }, 400);
        const version = d.versiones.find((x) => x.id === v);
        version.texto = texto;
        const nombre = String(cuerpo.nombre ?? "").trim().slice(0, 60);
        if (nombre) version.nombre = nombre;
        version.editado = new Date().toISOString();
        await guardarPrompts(env, a.id, d);
        return json({ ok: true, id: a.id, version: v, activo: d.activo });
      }
      if (ruta === "/api/agente/prompt/usar") {
        d.activo = v;
        await guardarPrompts(env, a.id, d);
        return json({ ok: true, id: a.id, activo: d.activo });
      }
      if (ruta === "/api/agente/prompt/borrar") {
        if (v === "original") return json({ ok: false, error: "el prompt original no se puede borrar" }, 400);
        if (d.activo === v) return json({ ok: false, error: "está en uso: elige otro prompt antes de borrarlo" }, 400);
        d.versiones = d.versiones.filter((x) => x.id !== v);
        await guardarPrompts(env, a.id, d);
        return json({ ok: true, id: a.id, activo: d.activo });
      }
    }
    if (ruta === "/api/agente/instrucciones" && request.method === "POST") {
      const { id, texto } = await request.json();
      if (!CON_INSTRUCCIONES.includes(id)) return json({ ok: false, error: "este agente no recibe instrucciones" }, 400);
      const valor = String(texto || "").trim();
      if (valor.length > MAX_INSTRUCCIONES) return json({ ok: false, error: `máximo ${MAX_INSTRUCCIONES} caracteres` }, 400);
      const e = getEstado(env);
      if (env.CONTROL) {
        if (valor) await env.CONTROL.put("instrucciones:" + id, valor);
        else await env.CONTROL.delete("instrucciones:" + id);
      } else (e.instruccionesLocal ||= {})[id] = valor;
      const a = e.agentes.find((x) => x.id === id);
      if (a) a.instrucciones = valor;
      return json({ ok: true, id, instrucciones: valor });
    }
    // Simulador: GET muestra la última simulación (no simula); solo el botón
    // del panel arma una nueva y luego pide sus imágenes una por una.
    if (ruta === "/api/simulador" && request.method === "GET") return json({ ok: true, simulacion: await leerSimulacion(env) });
    if (ruta === "/api/simulador/nueva" && request.method === "POST") return json({ ok: true, simulacion: await nuevaSimulacion(env) });
    if (ruta === "/api/simulador/imagen" && request.method === "POST") {
      const { clave } = await request.json().catch(() => ({}));
      const r = await imagenSimulacion(env, String(clave || ""));
      return json(r, r.ok ? 200 : r.status || 400);
    }
    // Vigía: último informe y revisión a pedido (solo lee; funciona en pausa).
    if (ruta === "/api/vigia" && request.method === "GET") return json({ ok: true, informe: await leerKV(env, "vigia:informe", null) });
    if (ruta === "/api/vigia/revisar" && request.method === "POST") {
      const r = await ejecutarVigia(env, { forzar: true });
      return json(r, r.ok ? 200 : 400);
    }
    // Pestaña Prospectos: seguidores de la competencia pegados a mano.
    if (ruta === "/api/seguidores" && request.method === "GET") {
      const lista = await leerSeguidoresComp(env);
      const i = await interaccionVigente(env);
      return json({ ok: true, lista, maximo: MAX_SEGUIDORES, seguidos: seguidosRecientes(lista, partesFechaSantiago(new Date()).fechaISO), topes: { dia: i.maxSeguirDia, hora: i.maxSeguirHora, tanda: i.tamanoTanda, minutosEntreTandas: i.minutosEntreTandas } });
    }
    if (ruta.startsWith("/api/seguidores/") && request.method === "POST") {
      const cuerpo = await request.json().catch(() => ({}));
      let lista = await leerSeguidoresComp(env);
      if (ruta === "/api/seguidores/agregar") {
        const red = REDES.includes(cuerpo.red) ? cuerpo.red : "instagram";
        const { cuentas, ignoradas } = leerCuentas(cuerpo.texto, red);
        if (!cuentas.length) return json({ ok: false, error: "no encontré cuentas en el texto: pega una por línea (@usuario, usuario o el link del perfil)", ignoradas: ignoradas.slice(0, 20) }, 400);
        const r = agregarSeguidores(lista, cuentas, { origen: cuerpo.origen });
        await guardarSeguidoresComp(env, r.lista);
        return json({ ok: true, agregadas: r.agregadas, repetidas: r.repetidas, sinEspacio: r.sinEspacio, ignoradas: ignoradas.slice(0, 20), totalIgnoradas: ignoradas.length });
      }
      const claves = new Set(Array.isArray(cuerpo.claves) ? cuerpo.claves.map(String) : []);
      if (!claves.size) return json({ ok: false, error: "no elegiste cuentas" }, 400);
      if (ruta === "/api/seguidores/estado") {
        if (!ESTADOS_SEGUIDOR.includes(cuerpo.estado)) return json({ ok: false, error: "estado desconocido" }, 400);
        const ahora = new Date();
        const fechaHoy = partesFechaSantiago(ahora).fechaISO;
        let cambiadas = 0;
        lista = lista.map((s) => {
          if (!claves.has(claveSeguidor(s)) || s.estado === cuerpo.estado) return s;
          cambiadas++;
          const n = { ...s, estado: cuerpo.estado };
          if (cuerpo.estado === "seguido") { n.seguidoEl = ahora.toISOString(); n.seguidoDia = fechaHoy; }
          else { delete n.seguidoEl; delete n.seguidoDia; }
          return n;
        });
        await guardarSeguidoresComp(env, lista);
        const i = await interaccionVigente(env);
        const seguidos = seguidosRecientes(lista, fechaHoy, ahora);
        const avisos = [];
        if (seguidos.hoy > i.maxSeguirDia) avisos.push(`hoy van ${seguidos.hoy} seguidas: pasaste el tope de ${i.maxSeguirDia} al día`);
        if (seguidos.hora > i.maxSeguirHora) avisos.push(`en la última hora van ${seguidos.hora}: pasaste el tope de ${i.maxSeguirHora} por hora`);
        return json({ ok: true, cambiadas, seguidos, avisos });
      }
      if (ruta === "/api/seguidores/borrar") {
        const antes = lista.length;
        lista = lista.filter((s) => !claves.has(claveSeguidor(s)));
        await guardarSeguidoresComp(env, lista);
        return json({ ok: true, borradas: antes - lista.length });
      }
    }
    if (ruta === "/api/config" && request.method === "GET") {
      return json({ ok: true, config: getEstado(env).config, recomendada: CONFIG_RECOMENDADA, limites: LIMITES });
    }
    if (ruta === "/api/config" && request.method === "POST") {
      const cuerpo = await request.json();
      const e = getEstado(env);
      if (cuerpo.accion === "restaurar") {
        if (env.CONTROL) await env.CONTROL.delete("config");
        delete e.configLocal;
        e.config = validarConfig({}).config;
        return json({ ok: true, config: e.config, errores: [], avisos: [] });
      }
      const r = validarConfig(cuerpo.config);
      if (!r.ok) return json(r, 400);
      if (env.CONTROL) await env.CONTROL.put("config", JSON.stringify(r.config));
      else e.configLocal = r.config;
      e.config = r.config;
      return json(r);
    }
    if (ruta === "/api/ads/analizar" && request.method === "POST") {
      return json(analizarAds(await request.json()));
    }
    if (ruta === "/api/ads/simular" && request.method === "POST") {
      return json(simularAds(await request.json()));
    }
    if (ruta === "/api/plan" && request.method === "POST") {
      estado = estadoInicial();
      // El plan nuevo no toca el control del dueño: se reaplica desde KV
      // para que regenerar el plan nunca levante una pausa vigente.
      await cargarControl(env);
      return json(getEstado(env));
    }
    if (ruta.startsWith("/api/")) return json({ error: "ruta no encontrada", ruta }, 404);
    // Todo lo demás es el panel (assets estáticos de ../panel).
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return json({ error: "panel no disponible en este entorno" }, 404);
  },

  // Tareas programadas (wrangler.toml):
  // - lunes 12:00 UTC (~09:00 Santiago): plan de la semana, búsqueda de
  //   clientes, radar de competencia e informe semanal;
  // - cada 30 minutos: piezas pendientes, publicación de lo aprobado,
  //   respuestas a comentarios y medición de lo publicado.
  async scheduled(controller, env, ctx) {
    const lunes = controller && controller.cron === "0 12 * * 1";
    const paso = (nombre, fn) => fn().catch((err) => registrarError(env, { origen: "cron", mensaje: `${nombre} falló: ` + String((err && err.message) || err), detalle: err && err.stack }));
    const trabajo = (async () => {
      if (lunes) await paso("El Orquestador del lunes", async () => console.log("Orquestador semanal:", JSON.stringify(await orquestarSemana(env))));
      await paso("La carga del estado", () => cargarControl(env));
      const e = getEstado(env);
      if (e.pausado || e.inicioFresco) return;
      if (lunes) await paso("El informe del lunes", () => informeDelLunes(env));
      await paso("El Diseñador", () => crearPiezasPendientes(env, e.semana));
      await paso("El Publicador", () => ejecutarPublicacion(env));
      await paso("Las historias", () => ejecutarHistorias(env));
      await paso("El Vigía", () => ejecutarVigia(env));
      await paso("Las respuestas a comentarios", () => ejecutarComentarios(env));
      await paso("Métricas", () => ejecutarMetricas(env));
      await paso("El archivo de imágenes", () => ejecutarArchivo(env));
    })();
    const conLog = trabajo.then(async () => {
      const e = getEstado(env);
      return registrarLog(env, { tipo: "sistema", origen: "cron", accion: lunes ? "Ronda programada del lunes (plan, clientes, radar e informe)" : "Ronda programada de cada 30 minutos", detalle: { semana: e.semana, pausado: !!e.pausado, inicioFresco: !!e.inicioFresco, agentesPausados: await agentesPausados(env).catch(() => []) } });
    });
    if (ctx && ctx.waitUntil) ctx.waitUntil(conLog);
    await conLog;
  },
};
export default worker;

// El Orquestador del lunes: deja listo el plan de la semana en el almacén.
// Respeta al dueño: con el sistema en pausa o en inicio fresco no crea nada.
export async function orquestarSemana(env) {
  const semana = inicioSemana();
  if (env && env.CONTROL) {
    if ((await env.CONTROL.get("pausado")) === "1") return { semana, sembrado: false, motivo: "sistema en pausa" };
    if ((await env.CONTROL.get("inicio_fresco")) === "1") return { semana, sembrado: false, motivo: "inicio fresco pendiente" };
  }
  const almacen = crearAlmacen(env);
  const antes = (await almacen.listarTrabajos(semana)).length;
  await asegurarPlanSemanal(almacen, semana, env);
  const avanzados = await avanzarYGuardar(almacen, semana, env);
  const despues = (await almacen.listarTrabajos(semana)).length;
  return { semana, sembrado: despues > antes, trabajos: despues, avanzados };
}

// Lunes: búsqueda de clientes, seguidores nuevos, radar de competencia e
// informe semanal. El informe deja listo el trabajo de Métricas.
export async function informeDelLunes(env, { fetchFn = fetch } = {}) {
  const e = getEstado(env);
  const almacen = crearAlmacen(env);
  const semanaPasada = new Date(Date.parse(e.semana + "T00:00:00Z") - 7 * 864e5).toISOString().slice(0, 10);
  const trabajosPrevios = await almacen.listarTrabajos(semanaPasada);
  const pausados = await agentesPausados(env);
  if (!pausados.includes("crecimiento") && !pausados.includes("prospector") && (await claveConector(env, "google-maps"))) await ejecutarProspeccion(env, { fetchFn });
  const token = await tokenMeta(env);
  let seguidoresNuevos = null;
  let radar = await leerKV(env, "radar", []);
  if (token) {
    try {
      const actuales = await leerSeguidores({ token, fetchFn });
      const base = await leerKV(env, "metricas:seguidores", null);
      if (actuales !== null) {
        if (base && typeof base.cantidad === "number") seguidoresNuevos = actuales - base.cantidad;
        if (env && env.CONTROL) await env.CONTROL.put("metricas:seguidores", JSON.stringify({ cantidad: actuales, fecha: new Date().toISOString() }));
      }
    } catch {}
    try {
      radar = await leerCompetencia({ token, fetchFn, cuentas: validarConfig((await leerKV(env, "config", null)) || {}).config.crecimiento.competidores });
      if (env && env.CONTROL) await env.CONTROL.put("radar", JSON.stringify(radar));
    } catch (err) {
      await registrarError(env, { origen: "metricas", mensaje: "El radar de competencia falló: " + String((err && err.message) || err) });
    }
  }
  const informe = armarInformeSemanal({
    semana: semanaPasada, trabajos: trabajosPrevios,
    historial: await leerKV(env, "metricas:historial", []),
    prospectos: await leerKV(env, "prospectos", []),
    seguidoresNuevos, radar,
  });
  if (env && env.CONTROL) await env.CONTROL.put("informe", JSON.stringify(informe));
  const resumen = `Informe de la semana del ${semanaPasada}: ${informe.publicaciones.length} publicaciones reales, ${informe.prospectosNuevos} prospectos nuevos${seguidoresNuevos === null ? "" : `, ${seguidoresNuevos} seguidores nuevos`}. Detalle en Analíticas.`;
  const cambios = (await almacen.listarTrabajos(e.semana))
    .filter((t) => t.tipo === "informe_semanal" && ["en_cola", "trabajando", "bloqueado"].includes(t.estado))
    .map((t) => ({ ...t, estado: "esperando_aprobacion", desde: t.estado, detalle: resumen, motivoRechazo: undefined }));
  if (cambios.length) await almacen.actualizarEstados(cambios);
  return informe;
}
