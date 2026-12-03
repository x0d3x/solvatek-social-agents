// Worker de Solvatek Social Agents (Cloudflare).
// API del panel: estado, trabajos, aprobaciones y analítica de Ads.
// La cola de trabajos, las publicaciones y las aprobaciones viven en D1
// (almacen.js); la pausa, los conectores y las claves, en KV (CONTROL).
// La memoria del Worker solo arma la vista de cada petición.

import { estadoInicial, sincronizarAgentes, crearPlanSemanal, aprobar, rechazar, analizarAds, simularAds, fijarPausa, fijarConector, TEMAS_SEMANALES, hashContenido, inicioSemana } from "./cola.js";
import { crearAlmacen } from "./almacen.js";

// Siembra el plan de la semana si aún no existe (idempotente).
async function asegurarPlanSemanal(almacen, semana) {
  const existentes = await almacen.listarTrabajos(semana);
  if (existentes.some((t) => !t.id.startsWith("prueba"))) return;
  await almacen.guardarTrabajos(crearPlanSemanal(semana));
}

const IDS_PRUEBA = ["prueba-pieza", "prueba-pub"];

// Clave de Gemini en uso: la pegada en el panel (KV) manda sobre el
// secreto del Worker, que queda de respaldo.
async function claveGemini(env) {
  const kv = env && env.CONTROL ? await env.CONTROL.get("clave:gemini") : null;
  if (kv) return { clave: kv, origen: "panel " + fin(kv) };
  if (env && env.GEMINI_API_KEY) return { clave: env.GEMINI_API_KEY, origen: "secreto del Worker " + fin(env.GEMINI_API_KEY) };
  return { clave: null, origen: null };
}

// Últimos 4 caracteres de una clave, como los muestra AI Studio: sirven
// para saber cuál se está usando sin revelar el valor.
function fin(clave) {
  return clave ? "…" + String(clave).trim().slice(-4) : "";
}

// Resultado de la última prueba real de un servicio (se muestra en la
// tarjeta del conector). Cambiar o quitar la clave borra las pruebas.
const PRUEBAS = ["gemini", "gemini-imagen"];
async function guardarPrueba(env, id, ok, detalle) {
  if (env && env.CONTROL) await env.CONTROL.put("prueba:" + id, JSON.stringify({ ok, detalle, fecha: new Date().toISOString() }));
}
function textoPrueba(nombre, p) {
  if (!p) return `${nombre}: aún sin probar`;
  const fecha = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" }).format(new Date(p.fecha));
  return `${nombre} (${fecha}): ${p.ok ? "OK" : "error"} — ${p.detalle}`;
}

let estado = null;
function getEstado(env) {
  if (!estado) estado = estadoInicial();
  // Gemini: el texto dice qué clave se usa y el resultado de la última
  // prueba real (verificación y generación de imagen), nada escrito a mano.
  const gemini = estado.conectores.find((c) => c.id === "gemini");
  const haySecretoGemini = !!(env && env.GEMINI_API_KEY);
  if (gemini && !gemini.desconectado && (haySecretoGemini || gemini.claveGuardada)) {
    const pruebas = estado.pruebas || {};
    const origen = gemini.claveGuardada
      ? `Usa la clave pegada en el panel (${gemini.finClave})` + (haySecretoGemini ? `; la del secreto del Worker (${fin(env.GEMINI_API_KEY)}) queda de respaldo` : "")
      : `Usa la clave guardada como secreto del Worker (GEMINI_API_KEY, ${fin(env.GEMINI_API_KEY)})`;
    gemini.via = [origen, textoPrueba("Verificación", pruebas.gemini), textoPrueba("Generación de imagen", pruebas["gemini-imagen"])].join(" · ");
    const fallo = [pruebas.gemini, pruebas["gemini-imagen"]].some((p) => p && p.ok === false);
    gemini.estado = fallo ? "con_error" : "clave_guardada";
  }
  // Una API guardada desde el panel marca al conector como listo.
  for (const c of estado.conectores) {
    if (c.claveGuardada && !c.desconectado && ["pendiente_secreto", "por_conectar", "sin_verificar"].includes(c.estado)) {
      c.estado = "clave_guardada";
    }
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
  // Honestidad de estados (2026-12-03): sin token de Meta asignado, los
  // conectores de Meta NO están conectados aunque la lista base diga
  // otra cosa. El token se obtuvo una vez y quedó revocado cuando
  // Carlos ordenó cancelar todo; desde entonces no se regeneró.
  const hayTokenMeta = !!(env && env.META_PAGE_TOKEN);
  for (const c of estado.conectores) {
    if (["instagram", "facebook", "meta-ads"].includes(c.id) && !hayTokenMeta && !c.claveGuardada && !c.desconectado && c.estado === "conectado") {
      c.estado = "pendiente_secreto";
      c.via = "Falta el token de la Página Solvatek.cl: se obtiene en la app de Meta «Solvatek Social Agents» (Explorador de la API Graph) y se pega en el campo API de aquí abajo.";
    }
  }
  // Piezas de imagen ya generadas (vista previa en el panel).
  estado.piezas = TEMAS_SEMANALES.filter((t) => t.imagen).map((t) => ({ tema: t.tema, titular: t.titular, imagen: "/" + t.imagen }));
  return sincronizarAgentes(estado);
}

// Verificación REAL de las APIs conectadas (botón del panel): prueba
// cada servicio con la clave asignada (secreto del Worker o clave
// guardada en KV) y reporta el resultado. Las claves nunca se devuelven.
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
  const { clave: claveG, origen } = await claveGemini(env);
  if (claveG) {
    let ok, detalle;
    try {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models", { headers: { "x-goog-api-key": claveG }, signal: AbortSignal.timeout(15000) });
      if (r.ok) {
        const d = await r.json();
        ok = true;
        detalle = `Clave válida (${origen}): Google responde con ${(d.models || []).length} modelos. La cuota de imágenes solo se comprueba generando una imagen.`;
      } else {
        ok = false;
        detalle = `Google rechazó la clave (${origen}, HTTP ${r.status}).`;
      }
    } catch {
      ok = false;
      detalle = "Sin respuesta de Google (red o tiempo agotado).";
    }
    await guardarPrueba(env, "gemini", ok, detalle);
    resultados.push({ id: "gemini", nombre: "Gemini (Google AI Studio)", ok, detalle });
  } else {
    resultados.push({ id: "gemini", nombre: "Gemini (Google AI Studio)", ok: null, detalle: "Sin clave asignada." });
  }
  // Token de la Página: el secreto, o el pegado en Instagram/Facebook. El
  // token de Meta Ads es otro permiso y no se mezcla con este.
  const kvPagina = (await claveKV("instagram")) || (await claveKV("facebook"));
  const tokenMeta = env.META_PAGE_TOKEN || kvPagina;
  const origenMeta = env.META_PAGE_TOKEN ? "secreto del Worker " + fin(env.META_PAGE_TOKEN) : "panel " + fin(kvPagina);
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
  for (const c of getEstado(env).conectores) {
    if (c.claveGuardada && c.id !== "gemini") {
      resultados.push({ id: c.id, nombre: c.nombre, ok: null, detalle: "Tiene una clave guardada en el panel; este servicio no ofrece una verificación remota simple." });
    }
  }
  return resultados;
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
    e.pruebas = {};
    for (const id of PRUEBAS) {
      const v = await env.CONTROL.get("prueba:" + id);
      if (v) e.pruebas[id] = JSON.parse(v);
    }
  }
  e.inicioFresco = fresco;
  // La cola sale siempre del almacén (D1 en línea): todos los nodos ven lo
  // mismo y las aprobaciones no se pierden cuando el Worker se reinicia.
  const almacen = crearAlmacen(env);
  if (!fresco) await asegurarPlanSemanal(almacen, e.semana);
  e.trabajos = await almacen.listarTrabajos(e.semana);
  e.publicados = await almacen.hashesPublicados();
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

// Guarda en el almacén la decisión que ya validó cola.js. La imagen de
// prueba de Gemini se retira de la cola una vez decidida.
async function decidirYGuardar(env, id, r, motivo = "") {
  if (!r.ok) return json(r, 400);
  const almacen = crearAlmacen(env);
  const g = await almacen.decidir(r.trabajo, motivo);
  if (!g.ok) return json(g, 409);
  if (IDS_PRUEBA.includes(String(id))) {
    await almacen.borrarTrabajos(IDS_PRUEBA);
    if (env.CONTROL) await env.CONTROL.delete("img:prueba");
  }
  return json(r);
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

export default {
  async fetch(request, env) {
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
    if (ruta === "/api/generar-imagen" && request.method === "POST") {
      // Prueba en vivo del Diseñador: genera UNA imagen con la API de
      // Gemini usando la clave asignada y, si sale, la deja esperando
      // aprobación en el panel. La imagen se guarda en KV y sus trabajos
      // en el almacén; el resultado queda como última prueba del conector.
      const { clave, origen } = await claveGemini(env);
      if (!clave) return json({ ok: false, error: "Gemini no tiene clave asignada" }, 400);
      const fallar = async (error, extra = {}) => {
        await guardarPrueba(env, "gemini-imagen", false, `${error} (clave del ${origen})`);
        return json({ ok: false, error, ...extra });
      };
      const prompt = "Ilustración vectorial plana para un post de Instagram de una empresa de software: una pequeña empresa moderna mirando su nueva página web en una pantalla grande, con un carrito de compras y un gráfico subiendo, estilo minimalista y limpio, paleta negro #171310, naranjo #FF5C00 y blanco, sin texto, sin letras, sin marcas de agua.";
      let r;
      try {
        r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent", {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": clave },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
          signal: AbortSignal.timeout(60000),
        });
      } catch {
        return fallar("Sin respuesta de Google (red o tiempo agotado)");
      }
      if (!r.ok) {
        const detalle = (await r.text()).slice(0, 400);
        const motivo = r.status === 429 ? ": sin cuota de imágenes en el proyecto de esa clave (suele faltar la facturación)" : "";
        return fallar(`Google rechazó la generación (HTTP ${r.status})${motivo}`, { status: r.status, detalle });
      }
      const d = await r.json();
      const partes = d?.candidates?.[0]?.content?.parts || [];
      const img = partes.find((p) => p.inlineData && p.inlineData.data);
      if (!img) return fallar("Google respondió sin imagen");
      if (!env.CONTROL) return json({ ok: false, error: "Sin base de control para guardar la imagen" });
      await env.CONTROL.put("img:prueba", img.inlineData.data);
      await env.CONTROL.put("img:prueba:mime", img.inlineData.mimeType || "image/png");
      await guardarPrueba(env, "gemini-imagen", true, `imagen generada (clave del ${origen})`);
      const e = getEstado(env);
      // Hash único por generación: cada imagen nueva es contenido nuevo.
      const base = { semana: e.semana, tema: "Prueba Gemini", hash: hashContenido("prueba-gemini|" + Date.now()) };
      const jobs = [
        { id: IDS_PRUEBA[0], agente: "disenador", tipo: "pieza_imagen", estado: "trabajando", detalle: "Imagen generada con la API de Gemini (prueba en vivo)", imagen: "/api/img/prueba", ...base },
        { id: IDS_PRUEBA[1], agente: "publicador", tipo: "publicacion", estado: "esperando_aprobacion", detalle: "Post de prueba con la imagen generada por Gemini", ...base },
      ];
      await crearAlmacen(env).guardarTrabajos(jobs, { reemplazar: true });
      e.trabajos = e.trabajos.filter((t) => !IDS_PRUEBA.includes(t.id)).concat(jobs);
      return json({ ok: true });
    }
    if (ruta === "/api/img/prueba" && request.method === "GET") {
      if (!env.CONTROL) return new Response("no", { status: 404 });
      const b64 = await env.CONTROL.get("img:prueba");
      if (!b64) return new Response("no", { status: 404 });
      const mime = (await env.CONTROL.get("img:prueba:mime")) || "image/png";
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Response(bytes, { headers: { "content-type": mime, "cache-control": "no-store" } });
    }
    if (ruta === "/api/estado") return json(getEstado(env));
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
      if (env.CONTROL) {
        await env.CONTROL.put("inicio_fresco", "1");
        await env.CONTROL.delete("img:prueba");
        await env.CONTROL.delete("trabajo_prueba"); // clave antigua (antes de D1)
      }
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
      // La clave cambia: las pruebas anteriores ya no dicen nada de ella.
      for (const pid of PRUEBAS.filter((x) => x.startsWith(id))) {
        await env.CONTROL.delete("prueba:" + pid);
        if (e.pruebas) delete e.pruebas[pid];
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
      const igOff = getEstado(env).conectores.find((c) => c.id === "instagram");
      if (igOff && igOff.desconectado) return json({ ok: false, error: "Instagram está desconectado: reconéctalo para publicar" }, 423);
      const { id } = await request.json();
      return decidirYGuardar(env, id, aprobar(getEstado(env), id));
    }
    if (ruta === "/api/rechazar" && request.method === "POST") {
      if (getEstado(env).pausado) return json({ ok: false, error: "Sistema en pausa: reanúdalo para rechazar" }, 423);
      const { id, motivo } = await request.json();
      return decidirYGuardar(env, id, rechazar(getEstado(env), id, motivo || ""), motivo);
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
    ctx.waitUntil(orquestarSemana(env).then((r) => console.log("Orquestador semanal:", JSON.stringify(r))));
  },
};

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
  await asegurarPlanSemanal(almacen, semana);
  const despues = (await almacen.listarTrabajos(semana)).length;
  return { semana, sembrado: despues > antes, trabajos: despues };
}
