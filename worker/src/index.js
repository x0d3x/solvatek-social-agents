// Worker de Solvatek Social Agents (Cloudflare).
// API del panel: estado, trabajos, aprobaciones y analítica de Ads.
// El estado vive en memoria en esta fase; schema.sql deja las tablas D1
// listas para persistirlo sin cambiar la API.

import { estadoInicial, sincronizarAgentes, aprobar, rechazar, analizarAds, simularAds, fijarPausa, fijarConector } from "./cola.js";

let estado = null;
function getEstado(env) {
  if (!estado) estado = estadoInicial();
  const gemini = estado.conectores.find((c) => c.id === "gemini");
  if (gemini && env && env.GEMINI_API_KEY && !gemini.desconectado) {
    gemini.estado = "clave_guardada";
    gemini.via = "Gemini API — clave del proyecto Solvatek Social Agents (cferrerbickell) como secreto del Worker; imágenes del plan gratuito en 429 al probar (2026-12-03), texto disponible";
  }
  const fb = estado.conectores.find((c) => c.id === "facebook");
  if (fb && env && env.META_PAGE_TOKEN && !fb.desconectado) {
    fb.estado = "conectado";
    fb.via = "Meta Graph API — token de Página guardado como secreto (caducidad: Nunca según Meta)";
  }
  const ig = estado.conectores.find((c) => c.id === "instagram");
  if (ig && env && env.META_PAGE_TOKEN && !ig.desconectado) {
    ig.estado = "conectado";
    ig.via = "Meta Graph API — @solvatek.cl vinculado a la Página Solvatek.cl (verificado 2026-12-03), token de Página como secreto";
  }
  return sincronizarAgentes(estado);
}


// Solo el dueño puede pausar/reanudar y desconectar/reconectar:
// exige la clave del panel guardada como secreto PANEL_CLAVE.
function claveValida(env, clave) {
  return !!(env && env.PANEL_CLAVE && clave && clave === env.PANEL_CLAVE);
}


// El control del dueño (pausa y desconexiones) se guarda en KV (binding
// CONTROL): la memoria del Worker no es consistente entre nodos, y la
// pausa tiene que valer en todas partes al instante.
async function cargarControl(env) {
  if (!env || !env.CONTROL) return;
  const e = getEstado(env);
  const p = await env.CONTROL.get("pausado");
  if (p !== null) e.pausado = p === "1";
  const d = await env.CONTROL.get("desconectados");
  if (d) for (const id of JSON.parse(d)) fijarConector(e, id, false);
}
async function guardarControl(env) {
  if (!env || !env.CONTROL) return;
  const e = getEstado(env);
  await env.CONTROL.put("pausado", e.pausado ? "1" : "0");
  await env.CONTROL.put("desconectados", JSON.stringify(e.conectores.filter((c) => c.desconectado).map((c) => c.id)));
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

    if (ruta.startsWith("/api/")) await cargarControl(env);
    if (ruta === "/api/estado") return json(getEstado(env));
    if (ruta === "/api/trabajos") return json(getEstado(env).trabajos);
    if (ruta === "/api/aprobaciones") {
      return json(getEstado(env).trabajos.filter((t) => t.estado === "esperando_aprobacion"));
    }
    if (ruta === "/api/pausa" && request.method === "POST") {
      const { pausar, clave } = await request.json();
      if (!claveValida(env, clave)) return json({ ok: false, error: "Clave inválida: solo Carlos puede pausar o reanudar el sistema" }, 403);
      fijarPausa(getEstado(env), pausar);
      await guardarControl(env);
      return json({ ok: true, pausado: getEstado(env).pausado });
    }
    if (ruta === "/api/conector" && request.method === "POST") {
      const { id, accion, clave } = await request.json();
      if (!claveValida(env, clave)) return json({ ok: false, error: "Clave inválida: solo Carlos puede desconectar o reconectar" }, 403);
      const r = fijarConector(getEstado(env), id, accion === "reconectar");
      if (r.ok) await guardarControl(env);
      return json(r, r.ok ? 200 : 400);
    }
    if (ruta === "/api/aprobar" && request.method === "POST") {
      if (getEstado(env).pausado) return json({ ok: false, error: "Sistema en pausa: reanúdalo para aprobar" }, 423);
      const igOff = getEstado(env).conectores.find((c) => c.id === "instagram");
      if (igOff && igOff.desconectado) return json({ ok: false, error: "Instagram está desconectado: reconéctalo para publicar" }, 423);
      const { id } = await request.json();
      const r = aprobar(getEstado(env), id);
      return json(r, r.ok ? 200 : 400);
    }
    if (ruta === "/api/rechazar" && request.method === "POST") {
      if (getEstado(env).pausado) return json({ ok: false, error: "Sistema en pausa: reanúdalo para rechazar" }, 423);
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
