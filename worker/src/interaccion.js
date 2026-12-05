// Interacción: responde los comentarios de @solvatek.cl con textos
// revisados (sin precios ni promesas), con tope diario. Cada tipo de
// comentario tiene varias versiones y se usa la menos repetida del día:
// la política de spam de Meta nombra el contenido repetido como señal.
// Viene de la versión que estaba en producción (2026-12-04).

import { META, FRASES_PROHIBIDAS, MARCAS_GENERADO_PUB } from "./publicacion.js";
import { NO_EXISTE } from "./metricas.js";

export const WHATSAPP_SOLVATEK = "+56 9 2065 6862";
export const TOPE_COMENTARIOS_DIA = 30;
export const USUARIO_PROPIO = "solvatek.cl";
export const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const PALABRAS_COMERCIAL = ["precio", "precios", "cuanto cuesta", "cuanto vale", "cuanto sale", "cotiz", "presupuesto", "contratar", "quiero una", "necesito una", "me interesa", "valor de", "cobran"];
export const PALABRAS_POSITIVO = ["excelente", "buenisimo", "buenísimo", "genial", "me encanta", "felicitaciones", "buen dato", "gracias", "seco", "crack"];
export const PALABRAS_SPAM = ["http://", "https://", "www.", "gana dinero desde casa", "sigueme", "sígueme", "follow me", "crypto", "bitcoin gratis"];
export function clasificarComentario(texto) {
  const t = norm(texto);
  if (PALABRAS_SPAM.some((p) => t.includes(norm(p)))) return "spam";
  if (PALABRAS_COMERCIAL.some((p) => t.includes(norm(p)))) return "comercial";
  if (PALABRAS_POSITIVO.some((p) => t.includes(norm(p)))) return "positivo";
  if (t.includes("?") || t.startsWith("como") || t.startsWith("que ") || t.includes("hacen")) return "consulta";
  return "general";
}
const W = WHATSAPP_SOLVATEK;
export const RESPUESTAS = {
  comercial: [
    `¡Hola! Gracias por tu interés 🙌 Cada proyecto es a medida, así que la cotización se arma según lo que necesites. Escríbenos al WhatsApp ${W} y te respondemos con una propuesta para tu negocio.`,
    `¡Qué bueno que te interese! Cotizamos cada proyecto según lo que tu negocio necesita. Cuéntanos tu idea por WhatsApp al ${W} y te enviamos una propuesta.`,
    `¡Gracias por escribir! Para darte un valor justo necesitamos conocer tu proyecto: háblanos al WhatsApp ${W} y lo vemos juntos.`,
    `¡Hola! Con gusto te cotizamos 😊 Mándanos un mensaje al WhatsApp ${W} con lo que tienes en mente y te respondemos con una propuesta a medida.`,
    `¡Buenísimo que lo estés evaluando! Cada solución la armamos a la medida de tu negocio. Escríbenos al ${W} por WhatsApp y te contamos cómo trabajamos.`,
    `¡Gracias por tu mensaje! La propuesta depende de lo que necesites, así que lo mejor es conversarlo: estamos en WhatsApp al ${W}.`,
  ],
  consulta: [
    `¡Buena pregunta! Hacemos páginas web, sistemas de gestión y apps a medida para negocios de todo Chile. Si nos cuentas tu caso por WhatsApp (${W}), te orientamos sin compromiso.`,
    `¡Hola! Sí, trabajamos con negocios de distintos rubros en web, sistemas y apps. Cuéntanos tu caso al WhatsApp ${W} y te decimos cómo podemos ayudarte.`,
    `¡Gracias por preguntar! Desarrollamos soluciones a medida: páginas web, software de gestión y aplicaciones. Escríbenos al ${W} y revisamos tu caso.`,
    `¡Hola! Depende de lo que necesites, pero seguro hay una forma de resolverlo. Háblanos por WhatsApp al ${W} y te orientamos sin costo.`,
    `¡Buena consulta! Cada negocio es distinto, por eso preferimos conocer tu caso. Estamos en WhatsApp al ${W} para conversarlo.`,
    `¡Hola! Te podemos ayudar con eso. Mándanos los detalles al WhatsApp ${W} y te respondemos con una recomendación para tu negocio.`,
  ],
  positivo: [
    "¡Muchas gracias! 🙌 Nos alegra que te sirva. Si tu negocio necesita una mano con su web o sus sistemas, aquí estamos.",
    "¡Gracias por el apoyo! 😊 Seguiremos compartiendo ideas para que los negocios crezcan con tecnología.",
    "¡Qué bueno que te gustó! Gracias por comentar, nos motiva a seguir publicando contenido útil.",
    "¡Te pasaste! 🙌 Gracias por tu comentario. Cualquier duda sobre web o sistemas, nos escribes.",
    "¡Mil gracias! Nos alegra que el contenido te aporte. Aquí estamos para lo que tu negocio necesite.",
    "¡Gracias de verdad! 😊 Comentarios así nos ayudan a saber qué temas compartir.",
  ],
  general: [
    "¡Gracias por comentar! 🙌 Cualquier duda sobre web, sistemas o apps para tu negocio, escríbenos cuando quieras.",
    "¡Gracias por pasar por aquí! Si tienes alguna pregunta sobre tecnología para tu negocio, te leemos.",
    "¡Hola! Gracias por tu comentario 😊 Estamos para ayudarte con tu web o tus sistemas cuando lo necesites.",
    "¡Gracias por sumarte a la conversación! Si quieres profundizar en algún tema, escríbenos.",
    "¡Se agradece el comentario! 🙌 Cualquier consulta sobre páginas web o software, aquí estamos.",
    "¡Gracias por estar atento a nuestras publicaciones! Si te surge una duda, nos escribes con confianza.",
  ],
};
// Índice inicial estable por comentario (para no partir siempre por la misma versión).
const semilla = (s) => [...String(s || "")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
// `usos`: cuántas veces se usó hoy cada versión ({ "comercial:2": 3 }).
export function respuestaParaComentario(comentario, { usos = {} } = {}) {
  const texto0 = comentario.texto || comentario.text || "";
  const clase = clasificarComentario(texto0);
  const lista = RESPUESTAS[clase];
  if (!lista) return { clase, texto: null, variante: null };
  const base = semilla(comentario.id || texto0) % lista.length;
  let elegido = base;
  for (let k = 0; k < lista.length; k++) {
    const n = (base + k) % lista.length;
    if ((usos[`${clase}:${n}`] || 0) < (usos[`${clase}:${elegido}`] || 0)) elegido = n;
  }
  return { clase, texto: lista[elegido], variante: `${clase}:${elegido}` };
}
// La versión más repetida del día (la usa el Vigía).
export const maxRepeticiones = (usos = {}) => Math.max(0, ...Object.values(usos || {}));
export function respuestaSegura(texto) {
  if (!texto) return false;
  const t = norm(texto);
  if (FRASES_PROHIBIDAS.some((f) => t.includes(norm(f)))) return false;
  if (MARCAS_GENERADO_PUB.some((f) => t.includes(norm(f)))) return false;
  if (/\$\s?\d/.test(texto)) return false;
  return true;
}
export async function postGraph(fetchFn, ruta, params, token) {
  const body = new URLSearchParams({ ...params, access_token: token });
  const r = await fetchFn(`https://graph.facebook.com/${META.version}/${ruta}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(2e4)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error && d.error.message || `HTTP ${r.status}`);
  return d;
}
export async function getGraph(fetchFn, ruta) {
  const r = await fetchFn(`https://graph.facebook.com/${META.version}/${ruta}`, { signal: AbortSignal.timeout(2e4) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error && d.error.message || `HTTP ${r.status}`);
  return d;
}
export async function leerComentariosDeMedia(mediaId, { token, fetchFn }) {
  const d = await getGraph(fetchFn, `${mediaId}/comments?fields=id,text,username,timestamp&access_token=${encodeURIComponent(token)}`);
  return (d.data || []).map((c) => ({ id: c.id, texto: c.text || "", usuario: c.username || "", fecha: c.timestamp || null, mediaId }));
}
export async function procesarComentarios({ token, fetchFn, mediaIds, respondidos = [], registro, fechaHoy, tope = TOPE_COMENTARIOS_DIA }) {
  const reg = { fecha: fechaHoy, cantidad: 0, usos: {}, ...registro || {} };
  if (reg.fecha !== fechaHoy) {
    reg.fecha = fechaHoy;
    reg.cantidad = 0;
    reg.usos = {};
  }
  reg.usos = { ...(reg.usos || {}) };
  const yaRespondidos = new Set(respondidos);
  const nuevosRespondidos = [];
  const resumen = { respondidos: 0, omitidosSpam: 0, omitidosPropios: 0, topeAlcanzado: false, sinPermiso: false, noExisten: [], errores: [] };
  for (const mediaId of mediaIds || []) {
    let comentarios = [];
    try {
      comentarios = await leerComentariosDeMedia(mediaId, { token, fetchFn });
    } catch (e) {
      if (NO_EXISTE.test(e.message)) {
        // La publicación ya no existe en Instagram (borrada): no se vuelve a pedir.
        resumen.noExisten.push(mediaId);
        continue;
      }
      resumen.errores.push(`No se pudieron leer comentarios de ${mediaId}: ${e.message}`);
      continue;
    }
    for (const c of comentarios) {
      if (yaRespondidos.has(c.id)) continue;
      if (norm(c.usuario) === USUARIO_PROPIO) {
        resumen.omitidosPropios++;
        yaRespondidos.add(c.id);
        nuevosRespondidos.push(c.id);
        continue;
      }
      const { clase, texto, variante } = respuestaParaComentario(c, { usos: reg.usos });
      if (clase === "spam" || !texto) {
        resumen.omitidosSpam++;
        yaRespondidos.add(c.id);
        nuevosRespondidos.push(c.id);
        continue;
      }
      if (!respuestaSegura(texto)) {
        resumen.errores.push(`Respuesta bloqueada por el Guardián para el comentario ${c.id}`);
        continue;
      }
      if (reg.cantidad >= tope) {
        resumen.topeAlcanzado = true;
        break;
      }
      try {
        await postGraph(fetchFn, `${c.id}/replies`, { message: texto }, token);
        reg.cantidad++;
        reg.usos[variante] = (reg.usos[variante] || 0) + 1;
        resumen.respondidos++;
        yaRespondidos.add(c.id);
        nuevosRespondidos.push(c.id);
      } catch (e) {
        if (/Missing Permission|\(#10\)|\(#200\)/i.test(e.message)) {
          // Al token le falta un permiso: no sirve seguir intentando en esta ronda.
          resumen.sinPermiso = true;
          resumen.errores.push(`No se pudo responder el comentario ${c.id}: ${e.message}. Al token de Meta le falta el permiso «instagram_manage_comments» (responder comentarios): genera un token nuevo que lo incluya y pégalo en Conectores.`);
          break;
        }
        resumen.errores.push(`No se pudo responder el comentario ${c.id}: ${e.message}`);
      }
    }
    if (resumen.topeAlcanzado || resumen.sinPermiso) break;
  }
  return { resumen, registro: reg, respondidos: [...yaRespondidos].slice(-500), nuevosRespondidos };
}
