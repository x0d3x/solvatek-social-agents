// Worker de Solvatek Social Agents (Cloudflare).
// API del panel: estado, trabajos, aprobaciones y analítica de Ads.
// El estado vive en memoria en esta fase; schema.sql deja las tablas D1
// listas para persistirlo sin cambiar la API.

import { estadoInicial, sincronizarAgentes, aprobar, rechazar, analizarAds, simularAds } from "./cola.js";

let estado = null;
function getEstado(env) {
  if (!estado) estado = estadoInicial();
  const gemini = estado.conectores.find((c) => c.id === "gemini");
  if (gemini && env && env.GEMINI_API_KEY) {
    gemini.estado = "clave_guardada";
    gemini.via = "Gemini API — clave del proyecto Solvatek Social Agents (cferrerbickell) como secreto del Worker; imágenes del plan gratuito en 429 al probar (2026-12-03), texto disponible";
  }
  const fb = estado.conectores.find((c) => c.id === "facebook");
  if (fb && env && env.META_PAGE_TOKEN) {
    fb.estado = "conectado";
    fb.via = "Meta Graph API — token de Página guardado como secreto (caducidad: Nunca según Meta)";
  }
  const ig = estado.conectores.find((c) => c.id === "instagram");
  if (ig && env && env.META_PAGE_TOKEN) {
    ig.estado = "pendiente_vinculo";
    ig.via = "Meta Graph API — tokens listos; falta vincular @solvatek.cl a la Página Solvatek.cl";
  }
  return sincronizarAgentes(estado);
}

function json(datos, status = 200) {
  return new Response(JSON.stringify(datos), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const ruta = url.pathname;

    if (ruta === "/api/estado") return json(getEstado(env));
    if (ruta === "/api/trabajos") return json(getEstado(env).trabajos);
    if (ruta === "/api/aprobaciones") {
      return json(getEstado(env).trabajos.filter((t) => t.estado === "esperando_aprobacion"));
    }
    if (ruta === "/api/aprobar" && request.method === "POST") {
      const { id } = await request.json();
      const r = aprobar(getEstado(env), id);
      return json(r, r.ok ? 200 : 400);
    }
    if (ruta === "/api/rechazar" && request.method === "POST") {
      const { id, motivo } = await request.json();
      const r = rechazar(getEstado(env), id, motivo || "");
      return json(r, r.ok ? 200 : 400);
    }
    if (ruta === "/api/ads/analizar" && request.method === "POST") {
      return json(analizarAds(await request.json()));
    }
    if (ruta === "/api/ads/simular" && request.method === "POST") {
      return json(simularAds(await request.json()));
    }
    if (ruta === "/api/plan" && request.method === "POST") {
      estado = estadoInicial();
      return json(getEstado(env));
    }
    if (ruta.startsWith("/api/")) return json({ error: "ruta no encontrada", ruta }, 404);
    // Todo lo demás es el panel (assets estáticos de ../panel).
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return json({ error: "panel no disponible en este entorno" }, 404);
  },
};
