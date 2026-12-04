// Worker de Solvatek Social Agents (Cloudflare).
// API del panel: estado, trabajos, aprobaciones y analítica de Ads.
// La cola de trabajos, las publicaciones y las aprobaciones viven en D1
// (almacen.js); la pausa, los conectores y las claves, en KV (CONTROL).
// La memoria del Worker solo arma la vista de cada petición.

import { estadoInicial, sincronizarAgentes, crearPlanSemanal, avanzarCola, aprobar, rechazar, analizarAds, simularAds, fijarPausa, fijarConector, TEMAS_SEMANALES, inicioSemana, temaAnuncio, PREFIJO_ANUNCIO, calcularTurnos } from "./cola.js";
import { crearAlmacen } from "./almacen.js";
import { CONFIG_RECOMENDADA, LIMITES, validarConfig } from "./config.js";
import { registrarError, listarErrores, borrarErrores } from "./errores.js";

// Lo que ya está hecho pasa a aprobación (o queda bloqueado con su motivo):
// ningún trabajo se queda estancado en "trabajando". No corre en pausa.
async function avanzarYGuardar(almacen, semana, env) {
  const trabajos = await almacen.listarTrabajos(semana);
  const cambios = avanzarCola(trabajos, await almacen.hashesPublicados(), { generadorImagen: await geminiListo(env) });
  if (cambios.length) await almacen.actualizarEstados(cambios);
  return cambios.length;
}

// Gemini listo para el Diseñador: API pegada en Conectores y sin desconectar.
async function geminiListo(env) {
  if (env && env.CONTROL) {
    if (!(await env.CONTROL.get("clave:gemini"))) return false;
    const d = await env.CONTROL.get("desconectados");
    return !(d ? JSON.parse(d) : []).includes("gemini");
  }
  return !!(env && env.GEMINI_LOCAL);
}

// --- Piezas de anuncio: el Diseñador atiende el encargo de Publicidad ---
// La imagen se genera con Gemini y se guarda en KV ("imagen:<id>", 30
// días); el trabajo queda apuntando a /api/imagen/<id>. Un intento por
// pieza a la vez y, si falla, se reintenta recién en una hora (cada
// imagen tiene costo).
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
  return [
    "Pieza vertical 4:5 para un anuncio pagado de Instagram y Facebook de Solvatek, empresa chilena de desarrollo web y sistemas de gestión para pymes.",
    `Servicio: ${tema.tema}. Escena: ${tema.anuncio.escena}.`,
    "Debe detener el scroll: un solo foco visual grande, composición audaz, alto contraste, fondo negro con acentos naranjo #FF5C00 y blanco, estilo ilustración 3D limpia y moderna.",
    "Deja aire en la parte superior para el titular que se agrega después. Sin texto, sin letras, sin números y sin logos dentro de la imagen.",
    instrucciones ? "Indicaciones de la marca: " + instrucciones : "",
  ].filter(Boolean).join(" ");
}

export async function crearPiezasAnuncio(env, semana) {
  const almacen = crearAlmacen(env);
  const pendientes = (await almacen.listarTrabajos(semana)).filter((t) => t.tipo === "pieza_anuncio" && t.estado === "trabajando" && !t.imagen);
  if (!pendientes.length || !(await geminiListo(env))) return 0;
  const clave = await claveGemini(env);
  if (!clave) return 0;
  let hechas = 0;
  for (const t of pendientes) {
    if (!(await bloqueo(env, "generando:" + t.id, 3600))) continue;
    const instrucciones = env && env.CONTROL ? (await env.CONTROL.get("instrucciones:disenador")) || "" : "";
    let r;
    try {
      r = await generarImagenPrueba(clave, promptAnuncio(t, instrucciones));
    } catch (err) {
      r = { ok: false, error: "Sin respuesta de Gemini (red o tiempo agotado): " + String((err && err.message) || err) };
    }
    if (!r.ok) {
      // El bloqueo queda una hora: así no se reintenta en cada visita.
      await registrarError(env, { origen: "gemini", mensaje: "El Diseñador no pudo crear la pieza del anuncio", detalle: r.error + " · se reintenta en una hora", ruta: t.id });
      await marcarReintento(env, t.id, 3600);
      continue;
    }
    const guardada = JSON.stringify({ mime: r.mime, data: r.imagen });
    if (env && env.CONTROL) await env.CONTROL.put("imagen:" + t.id, guardada, { expirationTtl: DIAS_IMAGEN * 86400 });
    else imagenesLocal.set(t.id, guardada);
    await almacen.ponerImagen(t.id, "api/imagen/" + encodeURIComponent(t.id));
    await soltar(env, "generando:" + t.id);
    await marcarReintento(env, t.id, 0);
    hechas++;
  }
  if (hechas) await avanzarYGuardar(almacen, semana, env);
  return hechas;
}
async function leerImagen(env, id) {
  const txt = env && env.CONTROL ? await env.CONTROL.get("imagen:" + id) : imagenesLocal.get(id);
  return txt ? JSON.parse(txt) : null;
}

// Agentes a los que se les puede escribir instrucciones desde su ficha.
const CON_INSTRUCCIONES = ["disenador"];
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
  await almacen.guardarTrabajos(crearPlanSemanal(semana));
  await marcarSembrada(env, semana);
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
  const claveGemini = await claveKV("gemini");
  if (claveGemini) resultados.push(await verificarGemini(claveGemini));
  for (const c of getEstado(env).conectores) {
    if (c.claveGuardada && !["google-maps", "gemini", "instagram", "facebook"].includes(c.id)) {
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
export const PROMPT_PRUEBA_IMAGEN = "Pieza vertical para Instagram de Solvatek, empresa chilena de desarrollo web y sistemas de gestión para pymes. Ilustración plana y moderna de un notebook y un celular mostrando una tienda en línea. Fondo negro, acentos naranjo #FF5C00 y blanco. Sin texto, sin letras y sin logos en la imagen.";
const MODELO_IMAGEN_RESPALDO = "gemini-2.5-flash-image";

export async function elegirModeloImagen(clave) {
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": clave }, signal: AbortSignal.timeout(15000) });
    const d = await r.json().catch(() => ({}));
    const candidatos = (d.models || [])
      .filter((m) => /gemini.*image/i.test(m.name || "") && (!m.supportedGenerationMethods || m.supportedGenerationMethods.includes("generateContent")))
      .map((m) => m.name.replace(/^models\//, ""));
    const orden = (n) => (/flash-image/.test(n) ? 0 : /nano-banana/.test(n) ? 1 : 2) + (/preview|exp/.test(n) ? 0.5 : 0);
    candidatos.sort((a, b) => orden(a) - orden(b));
    return candidatos[0] || MODELO_IMAGEN_RESPALDO;
  } catch {
    return MODELO_IMAGEN_RESPALDO;
  }
}

export async function generarImagenPrueba(clave, prompt) {
  const modelo = await elegirModeloImagen(clave);
  const inicio = Date.now();
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": clave },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: "4:5" } },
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
  const e = getEstado(env);
  const piezas = e.trabajos.filter((t) => t.semana === post.semana && t.tema === post.tema && t.tipo === "pieza_imagen" && esImagenGenerada(t.imagen));
  if (!piezas.length) return;
  const ids = piezas.map((t) => t.id);
  await almacen.quitarImagenes(ids);
  if (env && env.CONTROL) for (const id of ids) await env.CONTROL.delete("imagen:" + id);
  for (const t of piezas) { delete t.imagen; t.imagenBorrada = true; }
}

// Guarda en el almacén la decisión que ya validó cola.js.
async function decidirYGuardar(env, id, r, motivo = "") {
  if (!r.ok) return json(r, 400);
  const almacen = crearAlmacen(env);
  const g = await almacen.decidir(r.trabajo, motivo);
  if (!g.ok) return json(g, 409);
  if (r.trabajo.tipo === "publicacion" && r.trabajo.estado === "publicado") await limpiarImagenesPost(env, almacen, r.trabajo);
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
    try {
      return await worker.atender(request, env, ctx);
    } catch (err) {
      const ruta = new URL(request.url).pathname;
      await registrarError(env, { origen: "servidor", mensaje: String((err && err.message) || err), detalle: err && err.stack, ruta: request.method + " " + ruta });
      return json({ ok: false, error: "error interno: quedó registrado en la pestaña Errores" }, 500);
    }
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
    if (ruta.startsWith("/api/") && !sesionValida(request, env, token)) {
      return json({ ok: false, error: "Inicia sesión para usar el panel" }, 401);
    }

    if (ruta.startsWith("/api/")) await cargarControl(env);
    if (ruta === "/api/verificar" && request.method === "POST") {
      return json({ ok: true, resultados: await verificarApis(env) });
    }
    if (ruta === "/api/estado") {
      // El Diseñador atiende el encargo de Publicidad en segundo plano: la
      // generación tarda y no debe frenar el panel.
      const e = getEstado(env);
      if (!e.pausado && !e.inicioFresco && e.trabajos.some((t) => t.tipo === "pieza_anuncio" && t.estado === "trabajando" && !t.imagen)) {
        await tareaDeFondo(ctx, env, crearPiezasAnuncio(env, e.semana));
        if (!ctx) e.trabajos = await crearAlmacen(env).listarTrabajos(e.semana);
      }
      return json(getEstado(env));
    }
    const imagen = ruta.match(/^\/api\/imagen\/([^/]+)$/);
    if (imagen && request.method === "GET") {
      const d = await leerImagen(env, decodeURIComponent(imagen[1]));
      if (!d) return json({ ok: false, error: "imagen no encontrada (se borra tras publicar o a los 30 días)" }, 404);
      const bytes = Uint8Array.from(atob(d.data), (c) => c.charCodeAt(0));
      return new Response(bytes, { headers: { "content-type": d.mime || "image/png", "cache-control": "private, max-age=3600" } });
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
        await almacen.guardarTrabajos(crearPlanSemanal(e.semana));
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
      return decidirYGuardar(env, id, aprobar(getEstado(env), id));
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
      return json({ semana: e.semana, porAgente, publicaciones, aprobaciones, captacion });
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
      const prompt = String((d && d.prompt) || "").trim().slice(0, 1500) || PROMPT_PRUEBA_IMAGEN;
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
    if (ruta === "/api/agente/reiniciar" && request.method === "POST") {
      // Limpia el trabajo de un agente en la semana y lo pone a empezar de
      // nuevo desde el plan. Lo ya publicado (y sus piezas) no se toca;
      // el historial de aprobaciones se conserva.
      const { id } = await request.json();
      const e = getEstado(env);
      if (!e.agentes.some((a) => a.id === id)) return json({ ok: false, error: "agente no encontrado" }, 404);
      const plan = crearPlanSemanal(e.semana).map((t, i) => ({ ...t, orden: i }));
      const suyos = plan.filter((t) => t.agente === id);
      if (!suyos.length) return json({ ok: false, error: "este agente no tiene trabajo en el plan de la semana" }, 400);
      const almacen = crearAlmacen(env);
      const actuales = await almacen.listarTrabajos(e.semana);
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
        await tareaDeFondo(ctx, env, crearPiezasAnuncio(env, e.semana));
      }
      e.trabajos = await almacen.listarTrabajos(e.semana);
      return json({ ok: true, reiniciados: nuevos.length, postsVueltos: posts.length, conservados: suyos.length - nuevos.length, pausado: e.pausado });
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

  // Tarea programada (wrangler.toml: lunes 12:00 UTC, ~09:00 Santiago).
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(orquestarSemana(env)
      .then((r) => console.log("Orquestador semanal:", JSON.stringify(r)))
      .catch((err) => registrarError(env, { origen: "cron", mensaje: "El Orquestador del lunes falló: " + String((err && err.message) || err), detalle: err && err.stack })));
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
  await crearPiezasAnuncio(env, semana);
  const despues = (await almacen.listarTrabajos(semana)).length;
  return { semana, sembrado: despues > antes, trabajos: despues, avanzados };
}
