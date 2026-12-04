// Métricas: historial de publicaciones reales, lectura de insights,
// radar de competencia e informe semanal.
// Viene de la versión que estaba en producción (2026-12-04).

import { META } from "./publicacion.js";

export function registrarEnHistorial(historial, entrada) {
  const h = Array.isArray(historial) ? historial : [];
  if (h.some((x) => x.mediaId === entrada.mediaId)) return h;
  return [...h, entrada].slice(-200);
}
export function actualizarHistorial(historial, mediciones) {
  const h = Array.isArray(historial) ? historial : [];
  return h.map((x) => {
    const m = mediciones[x.mediaId];
    if (!m) return x;
    const interacciones = (m.likes || 0) + (m.comentarios || 0) + (m.compartidos || 0) + (m.guardados || 0);
    return { ...x, metricas: { ...m, interacciones, medidoEn: (new Date()).toISOString() } };
  });
}
export function resumenRendimiento(historial) {
  const porTema = new Map();
  for (const x of historial || []) {
    if (!x.metricas) continue;
    const t = porTema.get(x.tema) || { tema: x.tema, publicaciones: 0, alcanceTotal: 0, interaccionesTotal: 0 };
    t.publicaciones++;
    t.alcanceTotal += x.metricas.alcance || 0;
    t.interaccionesTotal += x.metricas.interacciones || 0;
    porTema.set(x.tema, t);
  }
  return [...porTema.values()].map((t) => ({
    ...t,
    alcancePromedio: Math.round(t.alcanceTotal / t.publicaciones),
    interaccionesPromedio: Math.round(t.interaccionesTotal / t.publicaciones)
  })).sort((a, b) => b.interaccionesPromedio - a.interaccionesPromedio);
}
export function temasGanadores(historial) {
  return resumenRendimiento(historial).map((t) => t.tema);
}
export async function getGraph(fetchFn, ruta) {
  const r = await fetchFn(`https://graph.facebook.com/${META.version}/${ruta}`, { signal: AbortSignal.timeout(2e4) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error && d.error.message || `HTTP ${r.status}`);
  return d;
}
export async function leerMetricasDePublicaciones(historial, { token, fetchFn }) {
  const mediciones = {};
  for (const x of historial || []) {
    if (!x.mediaId) continue;
    try {
      const d = await getGraph(fetchFn, `${x.mediaId}/insights?metric=reach,likes,comments,shares,saved&access_token=${encodeURIComponent(token)}`);
      const v = {};
      for (const fila of d.data || []) v[fila.name] = fila.values && fila.values[0] ? fila.values[0].value : 0;
      mediciones[x.mediaId] = {
        alcance: v.reach ?? null,
        likes: v.likes ?? 0,
        comentarios: v.comments ?? 0,
        compartidos: v.shares ?? 0,
        guardados: v.saved ?? 0
      };
    } catch {
    }
  }
  return mediciones;
}
export async function leerSeguidores({ token, fetchFn }) {
  const d = await getGraph(fetchFn, `${META.igId}?fields=followers_count&access_token=${encodeURIComponent(token)}`);
  return typeof d.followers_count === "number" ? d.followers_count : null;
}
export async function leerMediaPropios({ token, fetchFn, limite = 10 }) {
  const d = await getGraph(fetchFn, `${META.igId}/media?fields=id,permalink,timestamp&limit=${limite}&access_token=${encodeURIComponent(token)}`);
  return d.data || [];
}
export async function leerCompetencia({ token, fetchFn, cuentas }) {
  const resumenes = [];
  for (const cuenta of cuentas || []) {
    const usuario = String(cuenta).replace(/^@/, "").trim();
    try {
      const campos = `business_discovery.username(${usuario}){username,followers_count,media_count,media.limit(5){id,caption,like_count,comments_count,timestamp,permalink}}`;
      const d = await getGraph(fetchFn, `${META.igId}?fields=${encodeURIComponent(campos)}&access_token=${encodeURIComponent(token)}`);
      const bd = d.business_discovery;
      if (!bd) throw new Error("la API no devolvió datos de esta cuenta");
      const posts = bd.media && bd.media.data || [];
      const mejor = posts.length ? posts.reduce((a, b) => (b.like_count || 0) + (b.comments_count || 0) > (a.like_count || 0) + (a.comments_count || 0) ? b : a) : null;
      resumenes.push({
        cuenta: usuario,
        accesible: true,
        seguidores: bd.followers_count ?? null,
        totalPublicaciones: bd.media_count ?? null,
        recientes: posts.map((p) => ({
          fecha: p.timestamp || null,
          texto: String(p.caption || "").slice(0, 140),
          likes: p.like_count || 0,
          comentarios: p.comments_count || 0,
          link: p.permalink || null
        })),
        mejor: mejor ? { texto: String(mejor.caption || "").slice(0, 140), likes: mejor.like_count || 0, comentarios: mejor.comments_count || 0, link: mejor.permalink || null } : null
      });
    } catch (e) {
      resumenes.push({ cuenta: usuario, accesible: false, motivo: `no se pudo leer vía Graph API: ${e.message}` });
    }
  }
  return resumenes;
}
export function armarInformeSemanal({ semana, trabajos = [], historial = [], prospectos = [], seguidoresNuevos = null, radar = [] }) {
  const pubs = trabajos.filter((t) => t.tipo === "publicacion" && t.estado === "publicado");
  const bloqueadas = trabajos.filter((t) => t.tipo === "publicacion" && t.estado === "bloqueado");
  const hace7 = Date.now() - 7 * 24 * 3600 * 1e3;
  const medidasSemana = (historial || []).filter((x) => x.metricas && Date.parse(x.fechaISO) >= hace7);
  const alcanceTotal = medidasSemana.reduce((s, x) => s + (x.metricas.alcance || 0), 0);
  const porEstado = {};
  for (const p of prospectos) porEstado[p.estadoCRM || "nuevo"] = (porEstado[p.estadoCRM || "nuevo"] || 0) + 1;
  const nuevos = prospectos.filter((p) => !p.captadoEn || Date.parse(p.captadoEn) >= hace7).length;
  return {
    semana,
    generadoEn: (new Date()).toISOString(),
    publicaciones: pubs.map((t) => ({ tema: t.tema, link: t.link || null, linkFacebook: t.linkFacebook || null })),
    alcanceTotalMedido: medidasSemana.length ? alcanceTotal : null,
    publicacionesMedidas: medidasSemana.length,
    seguidoresNuevos,
    prospectosNuevos: nuevos,
    prospectosPorEstado: porEstado,
    bloqueadas: bloqueadas.map((t) => ({ tema: t.tema, motivo: t.motivoBloqueo || "sin motivo registrado" })),
    radar: (radar || []).map((r) => r.accesible ? { cuenta: r.cuenta, accesible: true, mejor: r.mejor } : { cuenta: r.cuenta, accesible: false, motivo: r.motivo })
  };
}
