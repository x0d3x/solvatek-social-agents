// Vigía: revisa lo que está publicado en Instagram @solvatek.cl y en la
// Página de Facebook (también lo que Carlos sube a mano), cuenta posts,
// historias y respuestas a comentarios, y avisa cuando hay riesgo de
// bloqueo. Solo lee: nunca publica ni borra nada.

import { META } from "./publicacion.js";

export const NIVELES = ["ok", "atencion", "riesgo"];
const DIA = 864e5;

async function leer(fetchFn, ruta, token) {
  const sep = ruta.includes("?") ? "&" : "?";
  const r = await fetchFn(`https://graph.facebook.com/${META.version}/${ruta}${sep}access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(2e4) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error((d.error && d.error.message) || `HTTP ${r.status}`);
  return d;
}

// Lee de Meta lo publicado. Cada lectura falla por separado: lo que no se
// pudo leer queda anotado en `faltantes` y no se cuenta.
export async function leerCuenta({ token, fetchFn }) {
  const datos = { posts: [], historias: [], postsFacebook: [], cuota: null, faltantes: [] };
  try {
    datos.posts = ((await leer(fetchFn, `${META.igId}/media?fields=id,caption,timestamp,media_type,media_product_type,comments_count,permalink&limit=50`, token)).data || [])
      .filter((m) => m.media_product_type !== "STORY");
  } catch (e) { datos.faltantes.push("posts de Instagram: " + e.message); }
  try {
    datos.historias = (await leer(fetchFn, `${META.igId}/stories?fields=id,timestamp`, token)).data || [];
  } catch (e) { datos.faltantes.push("historias de Instagram: " + e.message); }
  try {
    const d = await leer(fetchFn, `${META.igId}/content_publishing_limit?fields=quota_usage,config`, token);
    const fila = (d.data && d.data[0]) || {};
    datos.cuota = { usada: fila.quota_usage ?? null, total: (fila.config && fila.config.quota_total) ?? null };
  } catch (e) { datos.faltantes.push("cupo de publicación de la API: " + e.message); }
  try {
    datos.postsFacebook = (await leer(fetchFn, `${META.pageId}/published_posts?fields=id,created_time,message&limit=50`, token)).data || [];
  } catch (e) { datos.faltantes.push("posts de la Página de Facebook: " + e.message); }
  return datos;
}

const normalizar = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/#\S+/g, "").replace(/\s+/g, " ").trim();
// Primeras palabras del texto: dos posts con el mismo comienzo son el mismo post.
export const huellaTexto = (s) => normalizar(s).slice(0, 80);

// Arma el informe del Vigía con los topes de Configuración.
export function evaluarRiesgo({ posts = [], historias = [], postsFacebook = [], cuota = null, faltantes = [] }, config, { respuestasHoy = 0, ahora = new Date() } = {}) {
  const p = config.publicacion, i = config.interaccion;
  const desde = (ms) => (f) => ahora - new Date(f) < ms;
  const posts24 = posts.filter((m) => desde(DIA)(m.timestamp));
  const posts7 = posts.filter((m) => desde(7 * DIA)(m.timestamp));
  const fb24 = postsFacebook.filter((m) => desde(DIA)(m.created_time));
  const conteos = {
    postsInstagram24h: posts24.length,
    postsInstagram7d: posts7.length,
    historiasActivas: historias.length,
    postsFacebook24h: fb24.length,
    comentariosRecibidos7d: posts7.reduce((n, m) => n + (m.comments_count || 0), 0),
    respuestasHoy,
    cupoApi: cuota,
  };
  const alertas = [];
  const alerta = (nivel, texto) => alertas.push({ nivel, texto });
  if (posts24.length > p.maxPostsDia + 1) alerta("riesgo", `${posts24.length} posts en Instagram en 24 h (tope ${p.maxPostsDia})`);
  else if (posts24.length > p.maxPostsDia) alerta("atencion", `${posts24.length} posts en Instagram en 24 h (tope ${p.maxPostsDia})`);
  if (posts7.length > p.maxPostsSemana) alerta("atencion", `${posts7.length} posts en Instagram en 7 días (tope ${p.maxPostsSemana})`);
  if (fb24.length > p.maxPostsDia + 1) alerta("riesgo", `${fb24.length} posts en Facebook en 24 h (tope ${p.maxPostsDia})`);
  else if (fb24.length > p.maxPostsDia) alerta("atencion", `${fb24.length} posts en Facebook en 24 h (tope ${p.maxPostsDia})`);
  if (historias.length > 5) alerta("riesgo", `${historias.length} historias activas en 24 h`);
  else if (historias.length > 3) alerta("atencion", `${historias.length} historias activas en 24 h`);
  if (cuota && cuota.total) {
    const uso = cuota.usada / cuota.total;
    if (uso >= 0.8) alerta("riesgo", `cupo de publicación de la API al ${Math.round(uso * 100)}% (${cuota.usada} de ${cuota.total} en 24 h)`);
    else if (uso >= 0.5) alerta("atencion", `cupo de publicación de la API al ${Math.round(uso * 100)}% (${cuota.usada} de ${cuota.total} en 24 h)`);
  }
  if (respuestasHoy >= i.maxComentariosDia && i.maxComentariosDia > 0) alerta("atencion", `${respuestasHoy} respuestas a comentarios hoy: se llegó al tope de ${i.maxComentariosDia}`);
  // Posts muy seguidos.
  const horas = posts7.map((m) => new Date(m.timestamp).getTime()).sort((a, b) => a - b);
  for (let k = 1; k < horas.length; k++) {
    const h = (horas[k] - horas[k - 1]) / 36e5;
    if (h < p.minHorasEntrePosts) { alerta("atencion", `dos posts con ${h.toFixed(1)} h de diferencia (mínimo ${p.minHorasEntrePosts} h)`); break; }
  }
  // Posts repetidos (mismo comienzo del texto) en la última semana.
  const vistos = new Map();
  for (const m of posts7) {
    const h = huellaTexto(m.caption);
    if (!h) continue;
    if (vistos.has(h)) { alerta("riesgo", `post repetido en Instagram: «${String(m.caption).slice(0, 60)}…»`); break; }
    vistos.set(h, m.id);
  }
  if (faltantes.length) alerta("atencion", "no se pudo leer: " + faltantes.join("; "));
  const nivel = alertas.reduce((n, a) => (NIVELES.indexOf(a.nivel) > NIVELES.indexOf(n) ? a.nivel : n), "ok");
  return { fecha: ahora.toISOString(), nivel, conteos, alertas };
}

// ¿Este post ya está en Instagram? Compara el comienzo del texto con los
// posts reales de la cuenta.
export function yaPublicadoEnCuenta(caption, posts = []) {
  const h = huellaTexto(caption);
  if (!h) return null;
  return posts.find((m) => huellaTexto(m.caption) === h) || null;
}
