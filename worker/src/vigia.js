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

// Hashtags de un texto.
export const contarHashtags = (s) => (String(s || "").match(/#[\p{L}\p{N}_]+/gu) || []).length;

// Arma el informe del Vigía. Base (análisis del 2026-12-05):
// - «riesgo» solo con señales que Meta nombra: cupo de la API casi agotado
//   (número oficial, leído en vivo) y contenido repetido (política de spam).
// - «atención» para lo que pasa tu propio plan de Configuración: Meta no
//   publica cuántos posts o respuestas al día causan un bloqueo.
// - Las historias cuentan en el mismo cupo de la API; no tienen tope propio.
export const MAX_RESPUESTA_IGUAL = 3;
export function evaluarRiesgo({ posts = [], historias = [], postsFacebook = [], cuota = null, faltantes = [] }, config, { respuestasHoy = 0, respuestasIguales = 0, ahora = new Date() } = {}) {
  const p = config.publicacion, i = config.interaccion;
  const v = config.vigia || { cupoAtencionPct: 50, cupoRiesgoPct: 80, maxHashtags: 5, diasRepeticion: 7 };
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
  const sinNumero = "Meta no publica un número de bloqueo; es tu plan de Configuración";
  if (posts24.length > p.maxPostsDia) alerta("atencion", `${posts24.length} posts en Instagram en 24 h, más que tu plan de ${p.maxPostsDia} (${sinNumero})`);
  if (posts7.length > p.maxPostsSemana) alerta("atencion", `${posts7.length} posts en Instagram en 7 días, más que tu plan de ${p.maxPostsSemana}`);
  if (fb24.length > p.maxPostsDia) alerta("atencion", `${fb24.length} posts en Facebook en 24 h, más que tu plan de ${p.maxPostsDia} (${sinNumero})`);
  if (cuota && cuota.total) {
    const uso = cuota.usada / cuota.total;
    const txt = `cupo de publicación de la API al ${Math.round(uso * 100)}% (${cuota.usada} de ${cuota.total} en 24 h; posts, carruseles e historias cuentan juntos)`;
    if (uso * 100 >= v.cupoRiesgoPct) alerta("riesgo", txt);
    else if (uso * 100 >= v.cupoAtencionPct) alerta("atencion", txt);
  }
  if (respuestasHoy >= i.maxComentariosDia && i.maxComentariosDia > 0) alerta("atencion", `${respuestasHoy} respuestas a comentarios hoy: se llegó a tu tope de ${i.maxComentariosDia}`);
  // Respuestas automáticas con el mismo texto: contenido repetido.
  if (respuestasIguales > MAX_RESPUESTA_IGUAL) alerta("atencion", `una misma respuesta automática se usó ${respuestasIguales} veces hoy (más de ${MAX_RESPUESTA_IGUAL}): conviene bajar el tope de respuestas`);
  // Instagram acepta hasta 5 hashtags por post desde diciembre de 2025.
  const conMuchos = posts7.filter((m) => contarHashtags(m.caption) > v.maxHashtags);
  if (conMuchos.length) alerta("atencion", `${conMuchos.length} post(s) con más de ${v.maxHashtags} hashtags (Instagram acepta hasta 5): «${String(conMuchos[0].caption).slice(0, 50)}…»`);
  // Posts muy seguidos.
  const horas = posts7.map((m) => new Date(m.timestamp).getTime()).sort((a, b) => a - b);
  for (let k = 1; k < horas.length; k++) {
    const h = (horas[k] - horas[k - 1]) / 36e5;
    if (h < p.minHorasEntrePosts) { alerta("atencion", `dos posts con ${h.toFixed(1)} h de diferencia (mínimo ${p.minHorasEntrePosts} h)`); break; }
  }
  // Contenido repetido: la política de spam de Meta lo nombra como señal.
  const repetido = (lista, texto, fecha, red) => {
    const vistos = new Set();
    for (const m of lista.filter((x) => desde(v.diasRepeticion * DIA)(fecha(x)))) {
      const h = huellaTexto(texto(m));
      if (!h) continue;
      if (vistos.has(h)) { alerta("riesgo", `post repetido en ${red} en ${v.diasRepeticion} días: «${String(texto(m)).slice(0, 60)}…»`); return; }
      vistos.add(h);
    }
  };
  repetido(posts, (m) => m.caption, (m) => m.timestamp, "Instagram");
  repetido(postsFacebook, (m) => m.message, (m) => m.created_time, "Facebook");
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

// Revisión antes del diseño (pedido de Carlos, 2026-12-08): antes de que el
// Diseñador haga la pieza, el post no puede existir ya. Se compara el titular
// (lo que va dentro de la imagen) y el texto del Redactor con lo publicado
// en Instagram, el historial, los posts ya publicados de la cola y los otros
// posts de la semana. Devuelve el motivo o null.
export function postRepetido({ titular, copy, hash } = {}, { posts = [], titulares = [], copys = [], hashes = [], otros = [] } = {}) {
  if (hash && hashes.includes(hash)) return "ese mismo post ya se publicó";
  const t = huellaTexto(titular);
  if (t) {
    if (titulares.some((x) => huellaTexto(x) === t)) return `el titular «${titular}» ya se usó en un post publicado`;
    if (otros.some((o) => huellaTexto(o.titular) === t)) return `otro post de la semana ya tiene el titular «${titular}»`;
  }
  const c = huellaTexto(copy);
  if (c) {
    const igual = posts.find((m) => huellaTexto(m.caption) === c);
    if (igual) return "el texto del Redactor ya está en Instagram" + (igual.permalink ? " (" + igual.permalink + ")" : "");
    if (copys.some((x) => huellaTexto(x) === c)) return "el texto del Redactor ya se publicó";
    if (otros.some((o) => huellaTexto(o.copy) === c)) return "otro post de la semana ya tiene el mismo texto del Redactor";
  }
  return null;
}
