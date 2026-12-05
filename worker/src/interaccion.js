// Interacción: responde los comentarios de @solvatek.cl con textos fijos
// revisados (sin precios ni promesas), con tope diario.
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
export function respuestaParaComentario(comentario) {
  const clase = clasificarComentario(comentario.texto || comentario.text || "");
  switch (clase) {
    case "comercial":
      return {
        clase,
        texto: `¡Hola! Gracias por tu interés 🙌 Cada proyecto es a medida, así que la cotización se arma según lo que necesites. Escríbenos al WhatsApp ${WHATSAPP_SOLVATEK} y te respondemos con una propuesta para tu negocio.`
      };
    case "consulta":
      return {
        clase,
        texto: `¡Buena pregunta! Hacemos páginas web, sistemas de gestión y apps a medida para negocios de todo Chile. Si nos cuentas tu caso por WhatsApp (${WHATSAPP_SOLVATEK}), te orientamos sin compromiso.`
      };
    case "positivo":
      return { clase, texto: "¡Muchas gracias! 🙌 Nos alegra que te sirva. Si tu negocio necesita una mano con su web o sus sistemas, aquí estamos." };
    case "general":
      return { clase, texto: "¡Gracias por comentar! 🙌 Cualquier duda sobre web, sistemas o apps para tu negocio, escríbenos cuando quieras." };
    default:
      return { clase, texto: null };
  }
}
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
  const reg = { fecha: fechaHoy, cantidad: 0, ...registro || {} };
  if (reg.fecha !== fechaHoy) {
    reg.fecha = fechaHoy;
    reg.cantidad = 0;
  }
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
      const { clase, texto } = respuestaParaComentario(c);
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
