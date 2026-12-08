// Panel de la oficina de agentes. Consume la API del Worker
// (/api/estado, /api/aprobar, /api/rechazar, /api/ads/*).
// Si la API no responde (abrir el archivo suelto), muestra un aviso y
// trabaja con el estado vacío: nunca inventa datos.

const $ = (s) => document.querySelector(s);
let estado = null;

const TXT_ESTADO = {
  trabajando: "trabajando",
  esperando_aprobacion: "esperando tu aprobación",
  listo: "listo",
  en_cola: "en cola",
  bloqueado: "bloqueado",
  sin_tareas: "sin tareas",
  pausado: "en pausa",
  deshabilitado: "deshabilitado",
};

// Color de acento por zona (maqueta Canva aprobada): banda de la tarjeta,
// avatar y detalles comparten el mismo color.
const ZONA_COLOR = {
  Central: "#181410",
  "Diseño": "#FF5C00",
  Contenido: "#2563EB",
  "Publicación": "#0F766E",
  Ventas: "#B45309",
  Datos: "#475569",
  Ads: "#9D174D",
};
const colorZona = (z) => ZONA_COLOR[z] || "#FF5C00";
const iniciales = (nombre) => nombre.split(" ").map((p) => p[0]).slice(0, 2).join("");
// Texto visible de los estados de trabajo (con tildes, sin guiones bajos).
const TXT_TRABAJO = {
  trabajando: "trabajando",
  esperando_aprobacion: "esperando aprobación",
  listo: "listo",
  en_cola: "en cola",
  bloqueado: "bloqueado",
  sin_tareas: "sin tareas",
  pausado: "en pausa",
  aprobado: "aprobado",
  publicado: "publicado",
  rechazado: "rechazado",
};
// Qué se está aprobando, según el tipo de trabajo.
const TIPO_TRABAJO = {
  pieza_imagen: "pieza de imagen",
  copy: "texto del post",
  keyword: "keyword SEO",
  revision: "revisión del Guardián",
  publicacion: "publicación",
  encargo_anuncio: "encargo al Diseñador",
  pieza_anuncio: "pieza del anuncio",
  copy_anuncio: "texto del anuncio",
  revision_anuncio: "revisión de calidad y contexto",
  campana: "campaña en pausa",
  encargo_historia: "encargo de historia al Diseñador",
  pieza_historia: "pieza de la historia (9:16)",
  revision_historia: "revisión de la historia",
  publicacion_historia: "historia en Instagram",
  recoleccion_prospectos: "recolección de prospectos",
  analisis_prospectos: "análisis de prospectos",
};
const escaparHtml = (t) => String(t || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const txtTrabajo = (e) => TXT_TRABAJO[e] || e.replaceAll("_", " ");

// Timer de cada agente: cuenta regresiva hasta que vuelve a trabajar.
function faltaPara(iso) {
  let s = Math.max(0, Math.round((new Date(iso) - Date.now()) / 1000));
  if (s === 0) return "ahora";
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  if (d) return `en ${d} d ${h} h ${m} min`;
  if (h) return `en ${h} h ${String(m).padStart(2, "0")} min`;
  return `en ${m} min ${String(s).padStart(2, "0")} s`;
}
const fechaTimer = (iso) => new Date(iso).toLocaleString("es-CL", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
function timerAgente(a, corto = false) {
  const v = a.vuelve;
  if (!v) return "";
  if (corto) return v.hasta ? `<span class="timer-mini" data-hasta="${v.hasta}">⏱ ${faltaPara(v.hasta)}</span>` : "";
  return `<div class="timer-agente"><span class="timer-icono">⏱</span><div>
    <strong>Vuelve a trabajar:</strong> ${v.hasta ? `<span class="timer-cuenta" data-hasta="${v.hasta}">${faltaPara(v.hasta)}</span> <span class="ayuda">(${fechaTimer(v.hasta)})</span>` : ""}
    <div class="ayuda">${escaparHtml(v.texto)}</div></div></div>`;
}
setInterval(() => {
  document.querySelectorAll("[data-hasta]").forEach((el) => {
    const txt = faltaPara(el.dataset.hasta);
    el.textContent = el.classList.contains("timer-mini") ? "⏱ " + txt : txt;
  });
}, 1000);

async function api(ruta, opciones) {
  let r;
  try {
    r = await fetch(ruta, opciones);
  } catch (err) {
    reportarError("Sin conexión con el servidor", String(err && err.message), ruta);
    throw err;
  }
  if (r.status === 401 && ruta !== "/api/login") {
    mostrarLogin();
    throw new Error("401");
  }
  // Los 500 ya los registra el servidor; aquí solo se avisa en pantalla.
  // El error lleva el motivo que dio el servidor (por ejemplo, «Sistema en pausa»).
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    const err = new Error(d.error || ruta + " -> " + r.status);
    err.status = r.status;
    throw err;
  }
  return r.json();
}

/* ---------- Registro de errores del navegador ---------- */
// Se envían a /api/errores para verlos en la pestaña Errores. Con tope y
// sin repetir el mismo mensaje seguido, para no inundar el registro.
let erroresEnviados = 0;
const ultimosErrores = new Map();
function reportarError(mensaje, detalle, ruta) {
  if (erroresEnviados >= 20 || !$("#login").classList.contains("oculto")) return;
  const clave = mensaje + "|" + ruta;
  if (Date.now() - (ultimosErrores.get(clave) || 0) < 10000) return;
  ultimosErrores.set(clave, Date.now());
  erroresEnviados++;
  fetch("/api/errores", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ mensaje: String(mensaje).slice(0, 300), detalle: String(detalle || "").slice(0, 4000), ruta: ruta || location.pathname }) }).catch(() => {});
}
// «ResizeObserver loop…» es un aviso inofensivo del navegador, no un error.
const AVISO_INOFENSIVO = /ResizeObserver loop/i;
window.addEventListener("error", (e) => AVISO_INOFENSIVO.test(e.message || "") || reportarError("Error en el panel: " + e.message, `${e.filename || ""}:${e.lineno || ""}:${e.colno || ""}\n${(e.error && e.error.stack) || ""}`, "panel"));
window.addEventListener("unhandledrejection", (e) => {
  const m = String((e.reason && e.reason.message) || e.reason);
  if (m === "401") return;
  reportarError("Promesa sin manejar en el panel: " + m, e.reason && e.reason.stack, "panel");
});

function mostrarLogin() {
  $("#login").classList.remove("oculto");
  $("#btn-salir").classList.add("oculto");
}

async function cargar() {
  try {
    estado = await api("/api/estado");
  } catch (e) {
    if (String(e.message).includes("401")) return; // login ya visible
    oficinaSinConexion();
    $("#oficina").innerHTML = "<p>No se pudo conectar con la API. Levanta el servidor local: <code>node worker/servidor-local.js</code> y abre http://127.0.0.1:8787</p>";
    return;
  }
  $("#btn-salir").classList.remove("oculto");
  pintar();
}

$("#form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const datos = { usuario: $("#login-usuario").value.trim(), clave: $("#login-clave").value };
  const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(datos) });
  if (!r.ok) {
    $("#login-error").classList.remove("oculto");
    return;
  }
  $("#login-error").classList.add("oculto");
  $("#login").classList.add("oculto");
  $("#login-clave").value = "";
  await cargar();
});

$("#btn-salir").addEventListener("click", async () => {
  await fetch("/api/logout", { method: "POST" });
  location.reload();
});

// Contador hasta la próxima publicación (encabezado, visible en todas las pestañas).
let timerPub = null;
function pintarTimer() {
  const el = $("#timer-pub");
  if (!el) return;
  const t = textoProximaPublicacion(estado && estado.proximaPublicacion);
  el.textContent = t.texto;
  el.title = t.ayuda;
  el.classList.toggle("timer-pausa", t.pausa);
}

function pintar() {
  $("#semana").textContent = "Semana del " + estado.semana + " · " + estado.marca;
  pintarTimer();
  if (!timerPub) timerPub = setInterval(pintarTimer, 1000);
  $("#banner-pausa").classList.toggle("oculto", !estado.pausado);
  if (estado.pausado) {
    $("#banner-pausa").innerHTML = estado.inicioFresco
      ? "⏸ <strong>Sistema en pausa — inicio fresco.</strong> La cola está vacía y todo en cero; al reanudar se generará el plan semanal y comenzará el trabajo."
      : "⏸ <strong>Sistema en pausa.</strong> Nadie aprueba ni publica hasta que se reanude desde el botón Pausar/Reanudar.";
  }
  $("#btn-pausa").textContent = estado.pausado ? "▶ Reanudar" : "⏸ Pausar";
  pintarOficina();
  pintarAprobaciones();
  pintarCola();
  pintarMetricas();
  pintarCrecimiento();
  pintarContactos();
  if (vistaActual === "analiticas") cargarAnaliticas();
  pintarConectores();
  pintarConfig();
}

function pintarOficina() {
  if (window.OficinaIso) OficinaIso.actualizar(estado.agentes, { pausado: estado.pausado });
  try { localStorage.setItem("oficina-agentes", JSON.stringify(estado.agentes.map(({ id, nombre, zona, rol }) => ({ id, nombre, zona, rol })))); } catch {}
  const zonas = {};
  for (const a of estado.agentes) (zonas[a.zona] ||= []).push(a);
  $("#oficina").innerHTML = Object.entries(zonas).map(([zona, agentes]) => `
    <div class="zona" style="--zc:${colorZona(zona)}"><h3>${zona}</h3><div class="agentes-zona">
      ${agentes.map((a) => `
        <button class="agente est-${a.estado}" data-agente="${a.id}" style="--zc:${colorZona(zona)}">
          <span class="avatar">${iniciales(a.nombre)}</span>
          <span class="quien"><span class="nombre">${a.nombre}</span>
          <span class="estado-txt">${TXT_ESTADO[a.estado] || a.estado}</span>${timerAgente(a, true)}</span>
          <span class="punto"></span>
        </button>`).join("")}
    </div></div>`).join("");
  document.querySelectorAll("[data-agente]").forEach((b) =>
    b.addEventListener("click", () => verAgente(b.dataset.agente)));
}

function abrirDetalle() {
  $("#detalle").classList.add("abierto");
  $("#fondo-detalle").classList.remove("oculto");
}
function cerrarDetalle() {
  $("#detalle").classList.remove("abierto");
  $("#fondo-detalle").classList.add("oculto");
}

/* ---------- Vista previa ampliada de imágenes ---------- */
function abrirVisor(src, texto) {
  $("#visor-img").src = src;
  $("#visor-txt").textContent = texto || "";
  $("#visor").classList.remove("oculto");
}
function cerrarVisor() {
  $("#visor").classList.add("oculto");
  $("#visor-img").src = "";
}
document.addEventListener("click", (e) => {
  const img = e.target.closest(".img-previa");
  if (img) abrirVisor(img.getAttribute("src"), img.dataset.txt || img.alt || "");
});
$("#visor-cerrar").addEventListener("click", cerrarVisor);
$("#visor").addEventListener("click", (e) => { if (e.target.id === "visor") cerrarVisor(); });

/* ---------- Verificación de APIs conectadas ---------- */
// Corre sola al abrir Conectores y después de guardar una API; el botón
// queda para repetirla a mano. Nunca corren dos verificaciones a la vez.
let verificando = false;
async function verificarConectores() {
  if (verificando) return;
  verificando = true;
  const btn = $("#btn-verificar");
  const caja = $("#resultado-verificacion");
  btn.disabled = true;
  btn.textContent = "Verificando…";
  caja.innerHTML = `<p class="ayuda">Verificando las APIs conectadas…</p>`;
  try {
    const d = await api("/api/verificar", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    const hora = new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
    caja.innerHTML = `<p class="ayuda">Última verificación: ${hora}</p>` + d.resultados.map((r) => `
      <div class="verif-item">
        <span class="marca-ok ${r.ok === true ? "verif-ok" : r.ok === false ? "verif-mal" : "verif-na"}">${r.ok === true ? "✓" : r.ok === false ? "✗" : "–"}</span>
        <div><strong>${r.nombre}</strong><p>${r.detalle}</p></div>
        ${r.ok !== true && CONECTOR_DE_RESULTADO[r.id] ? `<button class="btn-conector btn-ir-conector" data-ir-conector="${CONECTOR_DE_RESULTADO[r.id]}">${r.id === "meta" ? "Pegar token" : "Pegar API"}</button>` : ""}
      </div>`).join("");
    await cargar(); // las tarjetas de conectores muestran la prueba recién hecha
  } catch {
    caja.innerHTML = "<p>No se pudo verificar (¿sesión vencida?).</p>";
  } finally {
    verificando = false;
    btn.disabled = false;
    btn.textContent = "Verificar de nuevo";
  }
}
$("#btn-verificar").addEventListener("click", verificarConectores);

// Un resultado de la verificación no es un conector: su botón lleva a la
// tarjeta donde se pega la API o el token (Meta → la de Instagram).
const CONECTOR_DE_RESULTADO = { meta: "instagram", "google-maps": "google-maps", gemini: "gemini" };
$("#resultado-verificacion").addEventListener("click", (e) => {
  const b = e.target.closest("[data-ir-conector]");
  if (!b) return;
  const tarjeta = document.getElementById("conector-" + b.dataset.irConector);
  if (!tarjeta) return;
  tarjeta.scrollIntoView({ behavior: "smooth", block: "center" });
  tarjeta.classList.add("resaltado");
  setTimeout(() => tarjeta.classList.remove("resaltado"), 1800);
  const campo = tarjeta.querySelector("[data-api-input]");
  if (campo) campo.focus({ preventScroll: true });
});

// APIs que usa el agente y en qué estado está cada una (según Conectores
// y la última verificación real).
function estadoApi(c) {
  const v = c.verificacion;
  if (c.desconectado) return ["rechazado", "desconectada", "La desconectaste desde Conectores."];
  if (v && v.ok === false) return ["rechazado", "con error", v.detalle];
  if (v && v.ok === true) return ["publicado", "funcionando", v.detalle];
  if (c.claveGuardada) return ["esperando_aprobacion", "guardada, sin verificar", "Tiene una API guardada; este servicio aún no tiene verificación automática."];
  return ["en_cola", "sin conectar", "Falta pegar la API o el token en Conectores."];
}
// Con qué agentes trabaja: cada nombre abre el detalle de ese agente.
function trabajaCon(a) {
  const filas = (a.trabajaCon || []).map(({ id, para }) => {
    const otro = estado.agentes.find((x) => x.id === id);
    if (!otro) return "";
    return `<li><button class="enlace-agente" data-ver-agente="${otro.id}">${escaparHtml(otro.nombre)}</button>${otro.pausado ? ' <span class="chip pausado">en pausa</span>' : ""} — ${escaparHtml(para)}</li>`;
  }).join("");
  return filas ? `<div class="trabaja-con"><p><strong>Trabaja con:</strong></p><ul>${filas}</ul></div>` : "";
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-ver-agente]");
  if (b) verAgente(b.dataset.verAgente);
});

function apisAgente(a) {
  const filas = (a.apis || []).map(({ id, uso }) => {
    const c = estado.conectores.find((x) => x.id === id);
    if (!c) return "";
    const [color, txt, detalle] = estadoApi(c);
    const cuando = c.verificacion && c.verificacion.fecha ? ` · verificada ${fechaCorta(c.verificacion.fecha)}` : "";
    return `<li class="api-agente"><div><strong>${escaparHtml(c.nombre)}</strong> <span class="chip ${color}">${txt}</span></div>
      <div class="via">Para: ${escaparHtml(uso)}${cuando}</div><div class="via">${escaparHtml(detalle)}</div></li>`;
  }).join("");
  return `<div class="apis-agente"><p><strong>APIs conectadas:</strong></p>
    ${filas ? `<ul>${filas}</ul><button class="btn-conector" data-ir-conectores>Ir a Conectores</button>` : `<p class="ayuda">No usa APIs externas.${a.sinConector ? " " + escaparHtml(a.sinConector) : ""}</p>`}
    ${filas && a.sinConector ? `<p class="ayuda">${escaparHtml(a.sinConector)}</p>` : ""}</div>`;
}
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-ir-conectores]")) { cerrarDetalle(); cambiarVista("conectores"); }
});

function verAgente(id) {
  const a = estado.agentes.find((x) => x.id === id);
  const mios = estado.trabajos.filter((t) => t.agente === id);
  $("#detalle").innerHTML = `
    <button class="btn-cerrar" data-cerrar aria-label="Cerrar detalle">✕</button>
    <div class="detalle-cab">
      <span class="avatar" style="--zc:${colorZona(a.zona)}">${iniciales(a.nombre)}</span>
      <div>
        <h2>${a.nombre}</h2>
        <span class="estado-chip est-${a.estado}"><span class="punto"></span>${TXT_ESTADO[a.estado] || a.estado}</span>
      </div>
    </div>
    <p><strong>Zona:</strong> ${a.zona}</p>
    <p><strong>Qué hace:</strong> ${a.resumen || a.rol}</p>
    ${a.aplica ? `<p><strong>Qué aplica:</strong> ${a.aplica}</p>` : ""}
    ${a.tareaActual ? `<p><strong>Tarea actual:</strong> ${a.tareaActual}</p>` : ""}
    ${timerAgente(a)}
    ${a.enEspera ? `<p class="aviso-espera">⏸ ${escaparHtml(a.enEspera)}</p>` : ""}
    ${trabajaCon(a)}
    ${apisAgente(a)}
    <p><strong>Trabajos esta semana (${mios.length}):</strong></p>
    ${mios.length ? `<ul>${mios.map((t) => `<li>${t.tema || t.tipo} — ${t.detalle}<span class="chip ${t.estado}">${txtTrabajo(t.estado)}</span></li>`).join("")}</ul>` : "<p>Sin trabajos asignados esta semana.</p>"}
    ${a.id === "disenador" && estado.piezas && estado.piezas.length ? `<p><strong>Imágenes generadas (vista previa):</strong></p><div class="miniaturas">${estado.piezas.map((p) => `<img class="img-previa" src="${p.imagen}" alt="${p.tema}" data-txt="${p.tema}">`).join("")}</div><p class="ayuda">Toca una imagen para verla en grande.</p>` : ""}
    ${a.id === "disenador" && a.instrucciones !== undefined ? `
    <div class="instrucciones">
      <label for="instrucciones-agente"><strong>Instrucciones para mejorar sus piezas</strong></label>
      <textarea id="instrucciones-agente" maxlength="1500" rows="5" placeholder="Ej.: fondos más oscuros, menos texto en la imagen, mostrar personas reales usando el sistema, siempre el logo arriba a la izquierda…">${escaparHtml(a.instrucciones)}</textarea>
      <div class="fila-instrucciones">
        <button class="btn-conector" data-guardar-instrucciones="${a.id}">Guardar instrucciones</button>
        <span id="resultado-instrucciones" role="status"></span>
      </div>
      <p class="ayuda">Se aplican a cada pieza nueva del Diseñador en cuanto se conecte la API de imágenes; mientras tanto quedan guardadas.</p>
    </div>` : ""}
    ${(a.apis || []).some((x) => x.id === "gemini") && (a.id === "disenador" || a.id === "carruseles") ? `<p><button class="btn-conector" data-probar-imagen>🖼 Probar imagen con Gemini</button></p>` : ""}
    ${a.deshabilitado ? `<p class="ayuda"><strong>Deshabilitado:</strong> no lee ni envía nada. Solo se activa por orden expresa de Carlos.</p>` : `<div class="reiniciar-agente">
      <p><strong>${a.pausado ? "Agente en pausa" : "Pausar este agente"}</strong></p>
      <p class="ayuda">${a.pausado
        ? "No avanza su trabajo hasta que lo reanudes. El resto de los agentes sigue trabajando."
        : `Deja a ${escaparHtml(a.nombre)} sin avanzar su trabajo; el resto sigue normal.${a.id === "publicidad" ? " En pausa, Publicidad no encarga anuncios: el Diseñador, el Redactor y el Guardián no reciben trabajo del anuncio." : ""}`}</p>
      <button class="btn-conector" data-pausar-agente="${a.id}" data-pausar="${a.pausado ? "0" : "1"}">${a.pausado ? "▶ Reanudar agente" : "⏸ Pausar agente"}</button>
      <span id="resultado-pausa-agente" role="status" class="ayuda"></span>
    </div>`}
    <div class="reiniciar-agente">
      <p><strong>Empezar de nuevo</strong></p>
      <p class="ayuda">Limpia los trabajos de ${escaparHtml(a.nombre)} de esta semana (rechazos, bloqueos y avances) y los vuelve a poner en marcha desde el plan. Lo ya publicado no se toca y el historial de aprobaciones se conserva. Si rehace una pieza de un post, ese post vuelve a esperar tu aprobación.</p>
      <button class="btn-conector peligro" data-reiniciar-agente="${a.id}">🔄 Limpiar y empezar de nuevo</button>
      <span id="resultado-reinicio" role="status" class="ayuda"></span>
    </div>
    ${limitesAgente(a.id)}
    <p class="regla">Regla de oro: nadie publica, contacta ni gasta sin tu aprobación.</p>`;
  abrirDetalle();
}

// Aprobaciones agrupadas por post: cada tarjeta muestra al equipo que lo
// arma (Diseñador → Redactor → SEO → Guardián → Publicador) y lo que
// entregó cada uno, para aprobar las piezas en contexto.
const CADENA_POST = ["pieza_imagen", "copy", "keyword", "revision", "publicacion"];
// Anuncio: Publicidad encarga → Diseñador crea → Redactor y Guardián revisan → campaña en pausa.
const CADENA_ANUNCIO = ["encargo_anuncio", "pieza_anuncio", "copy_anuncio", "revision_anuncio", "campana"];
// Historia: Historias encarga → Diseñador crea → Guardián revisa → Publicador la sube.
const CADENA_HISTORIA = ["encargo_historia", "pieza_historia", "revision_historia", "publicacion_historia"];
const esAnuncio = (tema) => String(tema || "").startsWith("Anuncio · ");
const esHistoria = (tema) => String(tema || "").startsWith("Historia · ");
const cadenaDe = (tema) => (esAnuncio(tema) ? CADENA_ANUNCIO : esHistoria(tema) ? CADENA_HISTORIA : CADENA_POST);
const CIERRE = ["publicacion", "campana", "publicacion_historia"];
const enCadena = (t) => CADENA_POST.includes(t.tipo) || CADENA_ANUNCIO.includes(t.tipo) || CADENA_HISTORIA.includes(t.tipo);
const txtPaso = (t) => (t.tipo === "encargo_anuncio" && t.estado === "aprobado" ? "encargo enviado" : txtTrabajo(t.estado));

function contenidoPaso(t) {
  if (t.tipo === "pieza_imagen" || t.tipo === "pieza_anuncio") return `<p><strong>Titular:</strong> ${t.detalle}</p>`;
  if (t.tipo === "pieza_historia") return `<p><strong>Frase:</strong> ${t.detalle}</p>`;
  if (t.tipo === "copy_anuncio") return `<p>${t.detalle}</p><p class="ayuda">${t.detalle.length} de 125 caracteres</p>`;
  if (t.tipo === "copy") return `<p>${t.detalle}</p><p class="tags">${(t.hashtags || []).map((h) => "#" + h).join(" ")}</p>`;
  if (t.tipo === "keyword") return `<p><strong>Keyword objetivo:</strong> ${t.detalle}</p>`;
  return `<p>${t.detalle}</p>`;
}

function botonesDecision(t) {
  return `<div class="acciones-paso">
    <button class="btn-aprobar" data-aprobar="${t.id}">${t.tipo === "publicacion" ? "Aprobar y publicar" : t.tipo === "publicacion_historia" ? "Aprobar historia" : t.tipo === "campana" ? "Aprobar campaña (queda en pausa)" : "Aprobar"}</button>
    <button class="btn-rechazar" data-rechazar="${t.id}">Rechazar</button></div>`;
}

function tarjetaPost(tema, trabajos) {
  const pasos = cadenaDe(tema).map((tipo) => trabajos.find((t) => t.tipo === tipo)).filter(Boolean);
  const piezas = pasos.filter((t) => !CIERRE.includes(t.tipo));
  const post = pasos.find((t) => CIERRE.includes(t.tipo));
  const imagen = (pasos.find((t) => ["pieza_imagen", "pieza_anuncio", "pieza_historia"].includes(t.tipo)) || {}).imagen;
  const aprobadas = piezas.filter((t) => ["aprobado", "publicado"].includes(t.estado)).length;
  const pendientes = piezas.filter((t) => t.estado === "esperando_aprobacion");
  const nombre = (id) => (estado.agentes.find((a) => a.id === id) || {}).nombre || id;
  return `<article class="pieza post-equipo">
    <div class="post-visual">
      <div class="pieza-head"><span class="arroba">@</span>solvatek.cl${esAnuncio(tema) ? ' <span class="etiqueta-ad">Anuncio</span>' : ""}<span class="chip ${post ? post.estado : ""}">${post ? txtTrabajo(post.estado) : ""}</span></div>
      ${imagen ? `<img class="img-previa" src="${imagen}" alt="Pieza: ${tema}" data-txt="${tema} — toca para ampliar">` : `<div class="sin-imagen">Sin imagen todavía</div>`}
    </div>
    <div class="post-cadena">
      <h3>${tema}</h3>
      <div class="progreso-post"><span style="width:${piezas.length ? (aprobadas / piezas.length) * 100 : 0}%"></span></div>
      <p class="ayuda">${aprobadas} de ${piezas.length} piezas aprobadas${post && post.estado === "en_cola" ? ` · ${esAnuncio(tema) ? "la campaña" : "el post"} se habilita al aprobar las ` + piezas.length : ""}</p>
      <div class="acciones-post">
        ${pendientes.length > 1 ? `<button class="btn-aprobar btn-todo" data-aprobar-todo="${pendientes.map((t) => t.id).join(",")}">Aprobar las ${pendientes.length} piezas pendientes</button>` : ""}
        ${trabajos.some((t) => t.estado !== "publicado") ? `<button class="btn-conector btn-peligro" data-borrar-post="${escaparHtml(tema)}">🗑 Borrar ${esAnuncio(tema) ? "el anuncio" : "el post"} completo</button>` : ""}
      </div>
      <ol class="pasos">
        ${pasos.map((t) => `<li class="paso-post est-${t.estado}">
          <div class="paso-cab"><span class="avatar mini" style="--zc:${colorZona((estado.agentes.find((a) => a.id === t.agente) || {}).zona)}">${iniciales(nombre(t.agente))}</span>
            <strong>${nombre(t.agente)}</strong><span class="paso-tipo">${TIPO_TRABAJO[t.tipo] || t.tipo}</span>
            <span class="chip ${t.estado}">${txtPaso(t)}</span></div>
          <div class="paso-cuerpo">${CIERRE.includes(t.tipo) ? `<p>${t.detalle}</p>` : contenidoPaso(t)}
            ${t.motivoRechazo ? `<p class="motivo">${t.motivoRechazo}</p>` : ""}
            ${t.estado === "esperando_aprobacion" ? botonesDecision(t) : ""}</div>
        </li>`).join("")}
      </ol>
      <button class="btn-conector btn-vista-post" data-vista-post="${escaparHtml(tema)}">👁 Vista previa del ${esAnuncio(tema) ? "anuncio" : "post"}</button>
    </div></article>`;
}

// Vista previa del post completo, como se verá en Instagram: la imagen del
// Diseñador, el copy y hashtags del Redactor, y abajo lo que aportó cada
// agente (keyword de SEO, revisión del Guardián, formato del Publicador).
function abrirVistaPost(tema) {
  if (esAnuncio(tema)) return abrirVistaAnuncio(tema);
  const de = (tipo) => estado.trabajos.find((t) => t.tema === tema && t.tipo === tipo) || null;
  const pieza = de("pieza_imagen"), copy = de("copy"), seo = de("keyword"), qa = de("revision"), pub = de("publicacion");
  const nombre = (id) => (estado.agentes.find((a) => a.id === id) || {}).nombre || id;
  const chip = (t) => (t ? `<span class="chip ${t.estado}">${txtTrabajo(t.estado)}</span>` : '<span class="chip">sin trabajo</span>');
  const aporte = (t, titulo, cuerpo) => `<li><div class="vp-aporte-cab"><strong>${t ? escaparHtml(nombre(t.agente)) : "—"}</strong> · ${titulo} ${chip(t)}</div>${cuerpo}${t && t.motivoRechazo ? `<p class="motivo">${escaparHtml(t.motivoRechazo)}</p>` : ""}</li>`;
  const tags = ((copy && copy.hashtags) || []).map((h) => "#" + escaparHtml(h)).join(" ");
  $("#vp-contenido").innerHTML = `
    <div class="vp-ig">
      <div class="vp-ig-cab"><span class="vp-logo">S</span><strong>solvatek.cl</strong><span class="ayuda">Instagram · Facebook</span></div>
      ${pieza && pieza.imagen ? `<img src="/${escaparHtml(pieza.imagen.replace(/^\//, ""))}" alt="Imagen del post: ${escaparHtml(tema)}">`
        : `<div class="sin-imagen vp-sin-imagen">${pieza && pieza.imagenBorrada ? "Imagen borrada tras publicar" : "Sin imagen todavía"}</div>`}
      <div class="vp-ig-iconos">♡ 💬 ↗</div>
      <p class="vp-ig-copy"><strong>solvatek.cl</strong> ${copy ? escaparHtml(copy.detalle) : '<span class="ayuda">El Redactor aún no entrega el copy.</span>'}</p>
      ${tags ? `<p class="vp-ig-tags">${tags}</p>` : ""}
    </div>
    <div class="vp-equipo">
      <h3>${escaparHtml(tema)}</h3>
      <p class="ayuda">Así queda el post con lo que crearon los agentes. ${pub ? "Estado del post: " + txtTrabajo(pub.estado) + "." : ""}</p>
      <ol class="vp-aportes">
        ${aporte(pieza, "imagen", pieza ? `<p>Titular de la pieza: ${escaparHtml(pieza.detalle)}</p>` : "")}
        ${aporte(copy, "texto y hashtags", copy ? `<p>${escaparHtml(copy.detalle)}</p>` : "")}
        ${aporte(seo, "keyword SEO", seo ? `<p>Keyword objetivo: <strong>${escaparHtml(seo.detalle)}</strong></p>` : "")}
        ${aporte(qa, "revisión de calidad", qa ? `<p>${escaparHtml(qa.detalle)}</p>` : "")}
        ${aporte(pub, "publicación", pub ? `<p>${escaparHtml(pub.detalle)}</p>` : "")}
      </ol>
    </div>`;
  $("#vista-post").classList.remove("oculto");
}
// Vista previa del anuncio como se ve en el feed (Patrocinado), con el
// encargo de Publicidad y lo que aportó cada agente.
function abrirVistaAnuncio(tema) {
  const de = (tipo) => estado.trabajos.find((t) => t.tema === tema && t.tipo === tipo) || null;
  const encargo = de("encargo_anuncio"), pieza = de("pieza_anuncio"), copy = de("copy_anuncio"), qa = de("revision_anuncio"), camp = de("campana");
  const nombre = (id) => (estado.agentes.find((a) => a.id === id) || {}).nombre || id;
  const chip = (t) => (t ? `<span class="chip ${t.estado}">${txtPaso(t)}</span>` : '<span class="chip">sin trabajo</span>');
  const aporte = (t, titulo, cuerpo) => `<li><div class="vp-aporte-cab"><strong>${t ? escaparHtml(nombre(t.agente)) : "—"}</strong> · ${titulo} ${chip(t)}</div>${cuerpo}${t && t.motivoRechazo ? `<p class="motivo">${escaparHtml(t.motivoRechazo)}</p>` : ""}</li>`;
  $("#vp-contenido").innerHTML = `
    <div class="vp-ig">
      <div class="vp-ig-cab"><span class="vp-logo">S</span><strong>solvatek.cl</strong><span class="ayuda">Patrocinado</span></div>
      ${copy ? `<p class="vp-ig-copy">${escaparHtml(copy.detalle)}</p>` : ""}
      ${pieza && pieza.imagen ? `<img src="/${escaparHtml(pieza.imagen.replace(/^\//, ""))}" alt="Pieza del anuncio: ${escaparHtml(tema)}">`
        : `<div class="sin-imagen vp-sin-imagen">${pieza && pieza.estado === "trabajando" ? "El Diseñador está creando la pieza…" : "Sin imagen todavía"}</div>`}
      <div class="vp-ad-pie"><strong>${pieza ? escaparHtml(pieza.detalle) : ""}</strong><span class="vp-ad-cta">Enviar WhatsApp</span></div>
    </div>
    <div class="vp-equipo">
      <h3>${escaparHtml(tema)}</h3>
      <p class="ayuda">Así queda el anuncio que armaron Publicidad y el Diseñador. ${camp ? "Campaña: " + txtTrabajo(camp.estado) + " (se crea en pausa)." : ""}</p>
      <ol class="vp-aportes">
        ${aporte(encargo, "encargo", encargo ? `<p>${escaparHtml(encargo.detalle)}</p>` : "")}
        ${aporte(pieza, "pieza llamativa", pieza ? `<p>Titular: ${escaparHtml(pieza.detalle)}</p>` : "")}
        ${aporte(copy, "texto del anuncio", copy ? `<p>${escaparHtml(copy.detalle)}</p>` : "")}
        ${aporte(qa, "calidad y contexto", qa ? `<p>${escaparHtml(qa.detalle)}</p>` : "")}
        ${aporte(camp, "campaña", camp ? `<p>${escaparHtml(camp.detalle)}</p>` : "")}
      </ol>
    </div>`;
  $("#vista-post").classList.remove("oculto");
}
function cerrarVistaPost() { $("#vista-post").classList.add("oculto"); }
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-vista-post]");
  if (b) { abrirVistaPost(b.dataset.vistaPost); return; }
  if (e.target.closest("[data-cerrar-vp]") || e.target.id === "vista-post") cerrarVistaPost();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#vista-post").classList.contains("oculto")) cerrarVistaPost(); });

function pintarAprobaciones() {
  const pendientes = estado.trabajos.filter((t) => t.estado === "esperando_aprobacion");
  $("#badge-aprob").textContent = pendientes.length || "";
  // Un post aparece si alguno de sus pasos espera tu aprobación.
  const temas = [...new Set(pendientes.filter(enCadena).map((t) => t.tema))];
  const sueltos = pendientes.filter((t) => !enCadena(t));
  const html = temas.map((tema) => tarjetaPost(tema, estado.trabajos.filter((t) => t.tema === tema))).join("") +
    sueltos.map((t) => `<article class="pieza"><div class="pieza-head">${(estado.agentes.find((a) => a.id === t.agente) || {}).nombre || t.agente}<span class="chip esperando_aprobacion">${TIPO_TRABAJO[t.tipo] || t.tipo}</span></div>
      <div class="pieza-body"><h3>${t.tema || ""}</h3>${contenidoPaso(t)}</div><div class="acciones">${botonesDecision(t)}</div></article>`).join("");
  $("#lista-aprobaciones").innerHTML = html || `<div class="vacio">Nada esperando. La oficina está al día.</div>`;
  $("#btn-vaciar-aprob").disabled = !pendientes.length;
  document.querySelectorAll("[data-aprobar]").forEach((b) =>
    b.addEventListener("click", async () => { await decidir("/api/aprobar", b.dataset.aprobar); }));
  document.querySelectorAll("[data-rechazar]").forEach((b) =>
    b.addEventListener("click", async () => {
      const motivo = prompt("Motivo del rechazo (queda registrado):") || "";
      await decidir("/api/rechazar", b.dataset.rechazar, motivo);
    }));
  // Borra de una vez todo el trabajo de un post (de todos los agentes),
  // sin rechazar pieza por pieza. Lo ya publicado no se toca.
  document.querySelectorAll("[data-borrar-post]").forEach((b) =>
    b.addEventListener("click", async () => {
      const tema = b.dataset.borrarPost;
      const ids = estado.trabajos.filter((t) => t.tema === tema && t.estado !== "publicado").map((t) => t.id);
      if (!ids.length) return;
      if (!confirm(`Se borrarán de la cola los ${ids.length} trabajos de «${tema}» (lo de cada agente: ${esAnuncio(tema) ? "encargo, imagen, texto, revisión y campaña" : "imagen, texto, keyword, revisión y publicación"}). No se puede deshacer. ¿Borrar?`)) return;
      b.disabled = true;
      try {
        const r = await api("/api/trabajos/borrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }) });
        if (!r.ok) alert("No se pudo borrar: " + r.error);
      } catch (err) { if (err.message !== "401") alert("No se pudo borrar: " + err.message); }
      await cargar();
      cambiarVista("aprobaciones");
    }));
  document.querySelectorAll("[data-aprobar-todo]").forEach((b) =>
    b.addEventListener("click", async () => {
      b.disabled = true;
      const errores = [];
      for (const id of b.dataset.aprobarTodo.split(",")) {
        try {
          const r = await api("/api/aprobar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
          if (!r.ok) errores.push(r.error);
        } catch (e) { errores.push(e.message); }
      }
      if (errores.length) alert("Algunas no se pudieron aprobar: " + errores.join("; "));
      await cargar();
      cambiarVista("aprobaciones");
    }));
}

async function decidir(ruta, id, motivo) {
  try {
    const r = await api(ruta, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, motivo }),
    });
    if (!r.ok) alert("No se pudo: " + r.error);
  } catch (err) {
    if (err.message !== "401") alert("No se pudo: " + err.message);
    if (err.status !== 423) return;
  }
  await cargar();
  cambiarVista("aprobaciones");
}

// Cola paginada (con scroll dentro de la tabla) y borrado por fila o por
// selección. Borrar pide confirmación; el registro de publicaciones
// (anti-duplicados) y el historial de aprobaciones no se tocan.
const POR_PAGINA_COLA = 10;
let paginaCola = 1;

function pintarCola() {
  const total = estado.trabajos.length;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA_COLA));
  paginaCola = Math.min(Math.max(1, paginaCola), paginas);
  const desde = (paginaCola - 1) * POR_PAGINA_COLA;
  const filas = estado.trabajos.slice(desde, desde + POR_PAGINA_COLA);
  $("#info-cola").textContent = total ? `Mostrando ${desde + 1}–${desde + filas.length} de ${total} trabajos` : "La cola está vacía.";
  $("#tabla-cola").innerHTML = `<thead><tr><th class="col-sel"><input type="checkbox" id="sel-todos" aria-label="Seleccionar los trabajos de esta página"></th><th>Agente</th><th>Tipo</th><th>Tema</th><th>Detalle</th><th>Estado</th><th></th></tr></thead><tbody>` +
    filas.map((t) => `<tr>
      <td class="col-sel"><input type="checkbox" data-sel-trabajo="${t.id}" aria-label="Seleccionar trabajo"></td>
      <td>${(estado.agentes.find((a) => a.id === t.agente) || {}).nombre || t.agente}</td>
      <td>${TIPO_TRABAJO[t.tipo] || t.tipo}</td><td>${t.tema || ""}</td><td>${t.detalle}${t.motivoRechazo ? `<div class="motivo">${t.motivoRechazo}</div>` : ""}${estadoPublicacion(t)}</td>
      <td><span class="chip ${t.estado}">${txtTrabajo(t.estado)}</span></td>
      <td><button class="btn-borrar-fila" data-borrar-trabajo="${t.id}" aria-label="Borrar trabajo" title="Borrar">🗑</button></td></tr>`).join("") + "</tbody>";
  $("#paginacion-cola").innerHTML = paginas > 1 ? `
    <button class="btn-conector" data-pagina="${paginaCola - 1}" ${paginaCola === 1 ? "disabled" : ""}>‹ Anterior</button>
    ${Array.from({ length: paginas }, (_, i) => `<button class="btn-conector ${i + 1 === paginaCola ? "pag-activa" : ""}" data-pagina="${i + 1}">${i + 1}</button>`).join("")}
    <button class="btn-conector" data-pagina="${paginaCola + 1}" ${paginaCola === paginas ? "disabled" : ""}>Siguiente ›</button>` : "";
  actualizarSeleccionCola();
}

// Post aprobado: por qué espera, o los enlaces una vez publicado.
function estadoPublicacion(t) {
  if (t.tipo !== "publicacion") return "";
  const link = (url, txt) => /^https:\/\//.test(String(url || "")) ? `<a href="${escaparHtml(url)}" target="_blank" rel="noopener">${txt}</a>` : "";
  if (t.estado === "publicado" && (t.link || t.linkFacebook)) return `<div class="estado-publicacion">Publicado ${fechaCorta(t.publicadoEn)} · ${[link(t.link, "Instagram"), link(t.linkFacebook, "Facebook")].filter(Boolean).join(" · ")}</div>`;
  if (t.estado === "aprobado") return `<div class="estado-publicacion ayuda">En la cola del Publicador${t.esperaIntervalo ? ": " + escaparHtml(t.esperaIntervalo) : " (sale en la próxima ronda, cada 30 min)"}</div>`;
  return "";
}

function seleccionCola() {
  return [...document.querySelectorAll("[data-sel-trabajo]:checked")].map((c) => c.dataset.selTrabajo);
}
function actualizarSeleccionCola() {
  const n = seleccionCola().length;
  $("#btn-borrar-sel").disabled = n === 0;
  $("#btn-borrar-sel").textContent = n ? `Borrar seleccionados (${n})` : "Borrar seleccionados";
}

async function borrarTrabajos(ids) {
  const texto = ids.length === 1 ? "¿Borrar este trabajo de la cola?" : `¿Borrar ${ids.length} trabajos de la cola?`;
  if (!confirm(texto + " No se puede deshacer.")) return;
  try {
    const r = await api("/api/trabajos/borrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }) });
    if (!r.ok) alert("No se pudo borrar: " + r.error);
  } catch { alert("No se pudo borrar: error de red"); }
  await cargar();
  cambiarVista("cola");
}

// Vaciar Aprobaciones: borra lo que espera tu decisión junto con el resto de
// su post o anuncio (si no, la cadena quedaría esperando para siempre).
$("#btn-vaciar-aprob").addEventListener("click", async () => {
  const pendientes = estado.trabajos.filter((t) => t.estado === "esperando_aprobacion");
  const temas = new Set(pendientes.filter(enCadena).map((t) => t.tema));
  const ids = estado.trabajos.filter((t) => (temas.has(t.tema) && t.estado !== "publicado") || (t.estado === "esperando_aprobacion" && !enCadena(t))).map((t) => t.id);
  if (!ids.length) return;
  if (!confirm(`Se borrarán ${ids.length} trabajos de la cola (${[...temas].join(", ") || "sueltos"}). No se puede deshacer. ¿Vaciar Aprobaciones?`)) return;
  try {
    const r = await api("/api/trabajos/borrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }) });
    if (!r.ok) alert("No se pudo vaciar: " + r.error);
  } catch { alert("No se pudo vaciar: error de red"); }
  await cargar();
  cambiarVista("aprobaciones");
});

// Cargar en Aprobaciones lo que está en cola (posts e historias de la semana).
$("#btn-cargar-aprob").addEventListener("click", async () => {
  if (!confirm("Los posts y las historias de esta semana pasarán por el Redactor, el Diseñador y el Guardián (aunque estén en pausa) y quedarán aquí esperando tu aprobación. Si un post ya existe, se borra esa versión y se hace una nueva. No se publica nada. ¿Cargar?")) return;
  const b = $("#btn-cargar-aprob");
  b.disabled = true;
  b.textContent = "Cargando… (genera imágenes, tarda unos minutos)";
  try {
    const r = await api("/api/aprobaciones/cargar", { method: "POST" });
    if (!r.ok) alert("No se pudo cargar: " + r.error);
    else if (r.enCurso) {
      // Corre en segundo plano: se refresca un rato hasta que lleguen.
      for (let i = 0; i < 20; i++) {
        await new Promise((ok) => setTimeout(ok, 30000));
        await cargar();
        cambiarVista("aprobaciones");
        if (estado.trabajos.filter((t) => t.tipo === "publicacion" || t.tipo === "publicacion_historia").every((t) => t.estado !== "en_cola")) break;
      }
    } else alert(`Listo: ${r.enAprobacion} esperan tu aprobación · ${r.rehechos} repetidos reescritos · ${r.imagenes} imágenes nuevas${r.sinImagen ? ` · ${r.sinImagen} sin imagen todavía (vuelve a cargar más tarde)` : ""}`);
  } catch (err) { alert("No se pudo cargar: " + ((err && err.message) || "error de red")); }
  b.disabled = false;
  b.textContent = "Cargar lo que está en cola";
  await cargar();
  cambiarVista("aprobaciones");
});

$("#vista-cola").addEventListener("click", (e) => {
  const pag = e.target.closest("[data-pagina]");
  if (pag && !pag.disabled) { paginaCola = Number(pag.dataset.pagina); pintarCola(); $(".cola-scroll").scrollTop = 0; return; }
  const fila = e.target.closest("[data-borrar-trabajo]");
  if (fila) { borrarTrabajos([fila.dataset.borrarTrabajo]); return; }
  if (e.target.id === "btn-borrar-sel") { const ids = seleccionCola(); if (ids.length) borrarTrabajos(ids); }
});
$("#vista-cola").addEventListener("change", (e) => {
  if (e.target.id === "sel-todos") document.querySelectorAll("[data-sel-trabajo]").forEach((c) => { c.checked = e.target.checked; });
  actualizarSeleccionCola();
});

function pintarMetricas() {
  const publicados = estado.trabajos.filter((t) => t.estado === "publicado").length;
  const enCurso = estado.trabajos.filter((t) => ["trabajando", "en_cola"].includes(t.estado)).length;
  const tarjetas = [
    ["Trabajos esta semana", estado.trabajos.length],
    ["Publicados (sesión)", publicados],
    ["En curso o en cola", enCurso],
    // Activo = ni el sistema ni el agente están en pausa, y no está deshabilitado.
    ["Agentes activos", (estado.pausado ? 0 : estado.agentes.filter((a) => !a.pausado && !a.deshabilitado).length) + " / " + estado.agentes.length],
    [estado.pausado ? "Agentes en pausa (sistema en pausa)" : "Agentes en pausa", (estado.pausado ? estado.agentes.length : estado.agentes.filter((a) => a.pausado || a.deshabilitado).length) + " / " + estado.agentes.length],
  ];
  $("#tarjetas-metricas").innerHTML = tarjetas.map(([nombre, cifra]) =>
    `<div class="tarjeta"><div class="cifra">${cifra}</div><div>${nombre}</div></div>`).join("") +
    `<p class="nota">Métricas mide cada publicación real (alcance e interacciones) cada 30 minutos con el token de Meta de Conectores; el informe y el radar se arman los lunes.</p>`;
}

// Detalle de Analíticas: se pide al entrar a la vista y en cada recarga
// mientras está abierta.
const fechaCorta = (f) => {
  if (!f) return "—";
  const d = new Date(/Z|[+-]\d\d:?\d\d$/.test(f) ? f : f.replace(" ", "T") + "Z");
  return isNaN(d) ? f : d.toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" });
};
const nombreAgente = (id) => (estado.agentes.find((a) => a.id === id) || {}).nombre || id || "—";

async function cargarAnaliticas() {
  cargarVigia();
  let d;
  try { d = await api("/api/analiticas"); } catch { return; }
  const aprobadas = d.aprobaciones.filter((a) => a.decision === "aprobado").length;
  $("#tabla-por-agente").innerHTML = `<thead><tr><th>Agente</th><th>Total</th><th>Detalle por estado</th></tr></thead><tbody>` +
    d.porAgente.map((a) => `<tr><td><strong>${escaparHtml(a.nombre)}</strong><div class="via">${escaparHtml(a.rol || "")}</div></td><td>${a.total}</td>
      <td>${Object.entries(a.porEstado).map(([e, n]) => `<span class="chip ${e}">${txtTrabajo(e)}: ${n}</span>`).join(" ") || '<span class="ayuda">sin trabajos esta semana</span>'}</td></tr>`).join("") + "</tbody>";

  const c = d.captacion;
  $("#detalle-captacion").innerHTML = `
    <p>Búsqueda de negocios en Google Maps: <span class="chip ${c.busquedaActiva ? "publicado" : "esperando_aprobacion"}">${c.busquedaActiva ? "activa" : c.estadoConector.replaceAll("_", " ")}</span>
    ${c.busquedaActiva ? "" : '<span class="ayuda">— pega y conecta la API de Google Maps en Conectores para empezar a recolectar.</span>'}</p>
    <div class="tabla-scroll"><table><thead><tr><th>Agente</th><th>Trabajo</th><th>Estado</th></tr></thead><tbody>
    ${c.trabajos.map((t) => `<tr><td>${escaparHtml(nombreAgente(t.agente))}</td><td>${escaparHtml(t.detalle || "")}${t.motivoRechazo ? `<div class="motivo">${escaparHtml(t.motivoRechazo)}</div>` : ""}</td><td><span class="chip ${t.estado}">${txtTrabajo(t.estado)}</span></td></tr>`).join("") || '<tr><td colspan="3" class="ayuda">No hay trabajos de captación esta semana.</td></tr>'}
    </tbody></table></div>
    `;

  const reales = d.reales || [];
  const enlace = (url, txt) => (url && /^https:\/\//.test(url) ? `<a href="${escaparHtml(url)}" target="_blank" rel="noopener">${txt}</a>` : "");
  const tablaReales = reales.length
    ? `<h4>Publicadas en Instagram y Facebook</h4><div class="tabla-scroll analitica-scroll"><table><thead><tr><th>Fecha</th><th>Tema</th><th>Alcance</th><th>Interacciones</th><th>Enlace</th></tr></thead><tbody>` +
      reales.map((p) => `<tr><td>${fechaCorta(p.fechaISO)}</td><td>${escaparHtml(p.tema || "—")}${p.formato === "historia" ? ' <span class="chip">historia</span>' : ""}</td><td>${p.alcance ?? "—"}</td><td>${p.interacciones ?? "—"}</td>
        <td>${p.noExiste ? '<span class="ayuda">ya no existe en Instagram</span>' : [enlace(p.link, "ver en Instagram"), enlace(p.linkFacebook, "ver en Facebook")].filter(Boolean).join(" · ") || '<span class="ayuda">link pendiente: Métricas lo trae en su próxima medición</span>'}</td></tr>`).join("") + "</tbody></table></div><h4>Registro del Publicador</h4>"
    : "";
  const pubs = d.publicaciones;
  $("#detalle-publicaciones").innerHTML = tablaReales + (pubs.length
    ? `<div class="tabla-scroll analitica-scroll"><table><thead><tr><th>Fecha</th><th>Tema</th><th>Plataforma</th><th>Enlace</th></tr></thead><tbody>` +
      pubs.map((p) => `<tr><td>${fechaCorta(p.publicada_en)}</td><td>${escaparHtml(p.tema || p.trabajo_id)}</td><td>${escaparHtml(p.plataforma)}</td>
        <td>${p.url_publicada && /^https:\/\//.test(p.url_publicada) ? `<a href="${escaparHtml(p.url_publicada)}" target="_blank" rel="noopener">ver post</a>` : '<span class="ayuda">aprobado, sin enlace aún</span>'}</td></tr>`).join("") + "</tbody></table></div>"
    : '<p class="ayuda">Aún no hay posts aprobados para publicar.</p>');

  $("#tabla-historial").innerHTML = d.aprobaciones.length
    ? `<thead><tr><th>Fecha</th><th>Decisión</th><th>Agente</th><th>Trabajo</th><th>Motivo</th></tr></thead><tbody>` +
      d.aprobaciones.map((a) => `<tr><td>${fechaCorta(a.fecha)}</td><td><span class="chip ${a.decision === "aprobado" ? "publicado" : "rechazado"}">${a.decision}</span></td>
        <td>${escaparHtml(nombreAgente(a.agente))}</td><td>${escaparHtml([TIPO_TRABAJO[a.tipo] || a.tipo, a.tema].filter(Boolean).join(" · ") || a.trabajo_id)}</td><td>${escaparHtml(a.motivo || "—")}</td></tr>`).join("") + "</tbody>"
    : '<tbody><tr><td class="ayuda">Aún no hay decisiones registradas.</td></tr></tbody>';
  $("#tarjetas-metricas .tarjeta-decisiones")?.remove();
  $("#tarjetas-metricas").insertAdjacentHTML("afterbegin", `<div class="tarjeta tarjeta-decisiones"><div class="cifra">${aprobadas} / ${d.aprobaciones.length - aprobadas}</div><div>Aprobadas / rechazadas</div></div>`);
}

// --- Crecimiento: informe, rendimiento, radar, captación y cuentas ---
// Todo lo que viene de fuera (Google Maps, Meta, el formulario del sitio)
// se escapa antes de pintarlo; los enlaces solo si son https.
const ESTADOS_CRM = ["nuevo", "contactado", "respondio", "reunion", "descartado"];
const ETIQUETA_ORIGEN_WEB = {
  instagram: "Instagram orgánico", facebook: "Facebook orgánico", google: "Google orgánico",
  instagram_ads: "Anuncio de Instagram", facebook_ads: "Anuncio de Facebook",
  meta_ads: "Anuncio de Meta", referido: "Referido (otro sitio)", directo: "Directo / sin origen",
};
const h = escaparHtml;
const enlace = (url, texto) => /^https:\/\//.test(String(url || "")) ? `<a href="${h(url)}" target="_blank" rel="noopener">${h(texto)}</a>` : "";
const vacio = (texto) => `<p class="ayuda">${texto}</p>`;

function pintarCrecimiento() {
  const inf = estado.informeSemanal;
  $("#informe-semanal").innerHTML = !inf ? vacio("El primer informe se arma el lunes con el plan semanal.") : `
    <div class="caja-dato"><strong>Semana del ${h(inf.semana)}</strong>
      <div class="via">Publicaciones reales: ${inf.publicaciones.length}${inf.publicaciones.map((p) => `<br>· ${h(p.tema)} ${enlace(p.link, "Instagram")} ${enlace(p.linkFacebook, "Facebook")}`).join("")}</div>
      <div class="via">Alcance medido: ${inf.alcanceTotalMedido === null ? "aún sin mediciones" : h(inf.alcanceTotalMedido) + " (" + h(inf.publicacionesMedidas) + " publicaciones)"} · Seguidores nuevos: ${inf.seguidoresNuevos === null ? "sin medición comparable aún" : h(inf.seguidoresNuevos)}</div>
      <div class="via">Prospectos nuevos: ${h(inf.prospectosNuevos)} · Piezas bloqueadas: ${inf.bloqueadas.length}${inf.bloqueadas.map((b) => `<br>· ${h(b.tema)}: ${h(b.motivo)}`).join("")}</div>
    </div>`;
  const rend = estado.rendimiento || [];
  $("#rendimiento").innerHTML = rend.length ? rend.map((r) => `
    <div class="caja-dato"><strong>${h(r.tema)}</strong>
    <div class="via">${h(r.publicaciones)} publicación(es) medida(s) · alcance promedio ${h(r.alcancePromedio)} · interacciones promedio ${h(r.interaccionesPromedio)}</div></div>`).join("") +
    vacio("El plan de cada lunes pone primero los temas de arriba.")
    : vacio("Todavía no hay publicaciones medidas: el ranking nace con la primera publicación real.");
  const radar = estado.radarCompetencia || [];
  $("#radar").innerHTML = radar.length ? radar.map((r) => `
    <div class="caja-dato"><strong>@${h(r.cuenta)}</strong>
    <div class="via">${r.accesible ? `${h(r.seguidores ?? "—")} seguidores · Lo que mejor le funcionó: ${r.mejor ? `«${h(r.mejor.texto)}» (${h(r.mejor.likes)} likes, ${h(r.mejor.comentarios)} comentarios)` : "sin publicaciones recientes legibles"}` : "No se pudo leer: " + h(r.motivo)}</div></div>`).join("")
    : vacio("El radar corre los lunes con el token de Meta de Conectores.");

  const lista = estado.prospectos || [];
  const pendientes = new Map((estado.seguimientosPendientes || []).map((p) => [p.placeId, p.diasSinRespuesta]));
  $("#lista-prospectos").innerHTML = lista.length ? lista.map((p) => `
    <div class="caja-dato">
      <strong>${h(p.nombre)}</strong> <span class="via">${h(p.rubro)} · ${h(p.direccion)}</span>
      <div class="via">Se le ofrece: <strong>${h(p.ofertaTexto)}</strong> — ${h(p.beneficio)}</div>
      <div class="via">Web: ${p.sitioWeb ? enlace(p.sitioWeb, p.sitioWeb) + ` (${h(String(p.estadoWeb || "").replaceAll("_", " "))})` : "sin sitio web"} · Tel: ${h(p.telefonoContacto || "—")} · Correo: ${h(p.correo || "—")}${p.rating ? ` · Google: ${h(p.rating)} (${h(p.resenas || 0)} reseñas)` : ""}</div>
      ${pendientes.has(p.placeId) ? `<div class="motivo">Seguimiento pendiente: ${h(pendientes.get(p.placeId))} días en «contactado» sin respuesta.</div>` : ""}
      <label class="via">Estado: <select data-crm="${h(p.placeId)}">${ESTADOS_CRM.map((e) => `<option value="${e}" ${e === (p.estadoCRM || "nuevo") ? "selected" : ""}>${e}</option>`).join("")}</select></label>
    </div>`).join("") : vacio("Todavía no hay prospectos: pulsa «Buscar clientes ahora» (usa la API de Google Maps de Conectores).");
  document.querySelectorAll("[data-crm]").forEach((s) => s.addEventListener("change", async () => {
    try {
      await api("/api/prospecto/estado", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ placeId: s.dataset.crm, estadoCRM: s.value }) });
    } catch { alert("No se pudo guardar el estado del prospecto."); }
    await cargar();
  }));
}

$("#btn-prospectar").addEventListener("click", async () => {
  const btn = $("#btn-prospectar");
  btn.disabled = true;
  btn.textContent = "Buscando clientes…";
  try {
    const d = await api("/api/prospectar", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    $("#resultado-prospeccion").textContent = d.ok ? `Listo: ${d.cantidad} negocios en la lista.` : "No se pudo buscar: " + d.error;
    await cargar();
  } catch {
    $("#resultado-prospeccion").textContent = "No se pudo buscar (revisa la pestaña Errores).";
  } finally {
    btn.disabled = false;
    btn.textContent = "Buscar clientes ahora (Google Maps)";
  }
});

function pintarContactos() {
  const contactos = estado.contactosWeb || [];
  $("#badge-contactos").textContent = contactos.length || "";
  $("#web-contactos").innerHTML = contactos.length ? contactos.map((c) => `
    <div class="caja-dato">
      <strong>${h(c.nombre)}</strong>${c.empresa ? ` <span class="via">(${h(c.empresa)})</span>` : ""}
      <div class="via">${fechaCorta(c.fecha)} · ${c.correo ? `<a href="mailto:${h(c.correo)}">${h(c.correo)}</a>` : ""} · ${h(c.telefono || "sin teléfono")}</div>
      <p class="mensaje-contacto">${h(c.mensaje)}</p>
    </div>`).join("") : vacio("Sin mensajes todavía: llegan solos cuando alguien escribe en el formulario de solvatek.cl.");
  const v = estado.webVisitas;
  if (!v || !v.porDia) {
    $("#web-stats").innerHTML = vacio("Sin visitas registradas aún: el conteo parte cuando el sitio envíe sus visitas a este panel.");
    return;
  }
  const dias = Object.keys(v.porDia).sort().reverse();
  const hoy = new Date().toISOString().slice(0, 10);
  const desde = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  const total7 = dias.filter((d) => d >= desde).reduce((s, d) => s + v.porDia[d].total, 0);
  $("#web-stats").innerHTML = `
    <div class="tarjetas">
      <div class="tarjeta"><div class="cifra">${(v.porDia[hoy] || {}).total || 0}</div><div>Visitas hoy</div></div>
      <div class="tarjeta"><div class="cifra">${total7}</div><div>Últimos 7 días</div></div>
    </div>` + dias.slice(0, 14).map((d) => `<div class="caja-dato"><strong>${h(d)}</strong>
    <div class="via">${h(v.porDia[d].total)} visita(s) · ${Object.entries(v.porDia[d].origenes || {}).map(([o, n]) => `${h(ETIQUETA_ORIGEN_WEB[o] || o)}: ${h(n)}`).join(" · ")}</div></div>`).join("");
}

function pintarConectores() {
  $("#lista-conectores").innerHTML = estado.conectores.map((c) => {
    const sinApi = c.desconectado || ["pendiente_secreto", "por_conectar", "sin_verificar"].includes(c.estado);
    const colorChip = ["conectado", "clave_guardada"].includes(c.estado) ? "publicado" : c.estado === "con_error" ? "rechazado" : "esperando_aprobacion";
    // Todos los controles juntos a la derecha y en tamaño pequeño.
    return `
    <div class="conector" id="conector-${c.id}"><div><strong>${c.nombre}</strong><div class="via">${c.via}</div>
    ${c.claveGuardada ? `<div class="via">API guardada ✓ termina en ${c.finClave || "…"} (el resto no se muestra)</div>` : ""}
    </div>
    <div class="acciones-conector">
      ${sinApi ? `<div class="api-clave">
        <input type="password" data-api-input="${c.id}" placeholder="Pegar API / token" aria-label="API de ${c.nombre}" autocomplete="off">
        <button class="btn-conector" data-guardar-api="${c.id}">Guardar API</button>
      </div>` : ""}
      <div class="fila-conector">
        <span class="chip ${colorChip}">${c.estado.replaceAll("_", " ")}</span>
        ${c.claveGuardada ? `<button class="btn-conector" data-quitar-api="${c.id}">Quitar API</button>` : ""}
        ${c.id === "gemini" && c.claveGuardada && !c.desconectado ? `<button class="btn-conector" data-probar-imagen>Probar imagen</button>` : ""}
        ${c.desconectado
          ? `<button class="btn-conector" data-reconectar="${c.id}">Conectar</button>`
          : `<button class="btn-conector peligro" data-desconectar="${c.id}">Desconectar</button>`}
      </div>
    </div></div>`;
  }).join("");
  document.querySelectorAll("[data-desconectar]").forEach((b) =>
    b.addEventListener("click", () => fijarConectorPanel(b.dataset.desconectar, "desconectar")));
  document.querySelectorAll("[data-reconectar]").forEach((b) =>
    b.addEventListener("click", () => fijarConectorPanel(b.dataset.reconectar, "reconectar")));
  document.querySelectorAll("[data-guardar-api]").forEach((b) =>
    b.addEventListener("click", () => guardarApiPanel(b.dataset.guardarApi)));
  document.querySelectorAll("[data-quitar-api]").forEach((b) =>
    b.addEventListener("click", () => quitarApiPanel(b.dataset.quitarApi)));
}

async function guardarApiPanel(id) {
  const input = document.querySelector(`[data-api-input="${id}"]`);
  const clave = (input && input.value || "").trim();
  if (!clave) { alert("Pega primero la API en el campo de texto."); return; }
  try {
    const r = await api("/api/conector/clave", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, clave }) });
    if (!r.ok) alert("No se pudo guardar: " + r.error);
  } catch (e) { alert("No se pudo guardar: error de red"); }
  await cargar();
  cambiarVista("conectores");
  verificarConectores(); // prueba al tiro la API recién guardada
}

async function quitarApiPanel(id) {
  try {
    const r = await api("/api/conector/clave", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, accion: "borrar" }) });
    if (!r.ok) alert("No se pudo quitar: " + r.error);
  } catch (e) { alert("No se pudo quitar: error de red"); }
  await cargar();
  cambiarVista("conectores");
}

async function fijarConectorPanel(id, accion) {
  try {
    const r = await api("/api/conector", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, accion }) });
    if (!r.ok) alert("No se pudo: " + r.error);
  } catch (e) { alert("No se pudo: error de red"); }
  await cargar();
}

$("#btn-pausa").addEventListener("click", async () => {
  const pausar = !(estado && estado.pausado);
  try {
    const r = await api("/api/pausa", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pausar }) });
    if (!r.ok) alert("No se pudo: " + r.error);
  } catch (e) { alert("No se pudo: error de red"); }
  await cargar();
});

let vistaActual = "oficina";
function cambiarVista(nombre) {
  const entra = nombre !== vistaActual;
  vistaActual = nombre;
  // Al entrar a Conectores, las APIs se verifican solas.
  if (entra && nombre === "conectores" && $("#login").classList.contains("oculto")) verificarConectores();
  if (entra && nombre === "analiticas" && $("#login").classList.contains("oculto")) cargarAnaliticas();
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("activo", b.dataset.vista === nombre));
  if (entra && nombre === "errores" && $("#login").classList.contains("oculto")) cargarErrores();
  if (entra && nombre === "agentes" && $("#login").classList.contains("oculto")) cargarPrompts();
  if (entra && nombre === "log" && $("#login").classList.contains("oculto")) cargarLog();
  if (entra && nombre === "prospectos" && $("#login").classList.contains("oculto")) cargarSeguidores();
  if (entra && nombre === "simulador" && $("#login").classList.contains("oculto")) cargarSimulador();
  for (const v of ["oficina", "agentes", "log", "aprobaciones", "cola", "analiticas", "contactos", "simulador", "prospectos", "conectores", "configuracion", "errores"]) {
    $("#vista-" + v).classList.toggle("oculto", v !== nombre);
  }
}
document.querySelectorAll("nav button").forEach((b) =>
  b.addEventListener("click", () => cambiarVista(b.dataset.vista)));

// Cierre del cajón de detalle: botón ✕, fondo oscuro o tecla Esc.
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-cerrar]")) cerrarDetalle();
});
$("#fondo-detalle").addEventListener("click", cerrarDetalle);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { if (!$("#visor").classList.contains("oculto")) cerrarVisor(); else cerrarDetalle(); }
});

const clp = (n) => n === null || n === undefined ? "—" : "$" + Math.round(n).toLocaleString("es-CL");

$("#form-ads").addEventListener("submit", async (e) => {
  e.preventDefault();
  const datos = {
    gasto: +$("#ads-gasto").value, leads: +$("#ads-leads").value, ventas: +$("#ads-ventas").value,
    ticketPromedio: +$("#ads-ticket").value, tasaCierre: +$("#ads-cierre").value,
  };
  const r = await api("/api/ads/analizar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(datos) });
  $("#resultado-ads").innerHTML =
    `Costo por lead: <strong>${clp(r.cpl)}</strong> · Costo por venta: <strong>${clp(r.cpa)}</strong> · ` +
    `Ingresos: <strong>${clp(r.ingresos)}</strong> · ROAS: <strong>${r.roas ? r.roas.toFixed(1) + "x" : "—"}</strong><br>` +
    `Tu CPL máximo sano es <strong>${clp(r.cplMaximo)}</strong> (ticket × tasa de cierre). ` +
    `Veredicto: <span class="semaforo ${r.semaforo}">${r.semaforo}</span>`;
});

$("#form-sim").addEventListener("submit", async (e) => {
  e.preventDefault();
  const datos = {
    presupuesto: +$("#sim-presupuesto").value, cplEstimado: +$("#sim-cpl").value,
    tasaCierre: +$("#ads-cierre").value, ticketPromedio: +$("#ads-ticket").value,
  };
  const r = await api("/api/ads/simular", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(datos) });
  $("#resultado-sim").innerHTML =
    `Con ese presupuesto: <strong>${r.leads} leads</strong> → <strong>${r.ventas} ventas</strong> estimadas → <strong>${clp(r.ingresosEstimados)}</strong> en ingresos.`;
});


// Instrucciones al agente desde su ficha (hoy: el Diseñador).
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-guardar-instrucciones]");
  if (!b) return;
  const id = b.dataset.guardarInstrucciones;
  const texto = $("#instrucciones-agente").value;
  const salida = $("#resultado-instrucciones");
  try {
    const r = await fetch("/api/agente/instrucciones", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, texto }) }).then((x) => x.json());
    if (!r.ok) { salida.textContent = "No se guardó: " + r.error; return; }
    const a = estado.agentes.find((x) => x.id === id);
    if (a) a.instrucciones = r.instrucciones;
    salida.textContent = r.instrucciones ? "✓ Guardadas" : "✓ Instrucciones borradas";
  } catch { salida.textContent = "No se guardó: error de red"; }
});

/* ---------- Configuración de tiempos e intervalos ---------- */
const CAMPOS_CONFIG = {
  publicacion: [
    ["maxPostsDia", "Posts por día", "number"],
    ["maxPostsSemana", "Posts por semana", "number"],
    ["minHorasEntrePosts", "Horas mínimas entre posts", "number"],
    ["horaInicio", "Publicar desde", "time"],
    ["horaFin", "Publicar hasta", "time"],
    ["variacionMinutos", "Variación al azar del horario (min)", "number"],
    ["esperaTrasErrorMin", "Espera tras un error de Meta (min)", "number"],
  ],
  interaccion: [
    ["maxSeguirDia", "Cuentas que sigues a mano por día", "number"],
    ["maxSeguirHora", "Cuentas que sigues a mano por hora", "number"],
    ["tamanoTanda", "Cuentas por tanda (a mano)", "number"],
    ["minutosEntreTandas", "Minutos entre tandas", "number"],
    ["maxComentariosDia", "Respuestas automáticas a comentarios por día", "number"],
  ],
  vigia: [
    ["cupoAtencionPct", "Cupo de la API usado que da «atención» (%)", "number"],
    ["cupoRiesgoPct", "Cupo de la API usado que da «riesgo» (%)", "number"],
    ["maxHashtags", "Hashtags por post en Instagram", "number"],
    ["diasRepeticion", "Días en que un texto repetido es spam", "number"],
  ],
};
const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
let refConfig = null; // { recomendada, limites } desde /api/config

function limitesAgente(id) {
  const c = estado && estado.config;
  if (!c) return "";
  const p = c.publicacion, i = c.interaccion;
  if (id === "publicador") return `<p><strong>Límites vigentes (Configuración):</strong> máximo ${p.maxPostsDia} posts al día y ${p.maxPostsSemana} a la semana, mínimo ${p.minHorasEntrePosts} h entre posts, solo entre ${p.horaInicio} y ${p.horaFin} (${p.dias.map((d) => DIAS[d]).join(", ")}).</p>`;
  if (id === "crecimiento") return `<p><strong>Límites vigentes (Configuración):</strong> cuando sigues a mano desde Prospectos, máximo ${i.maxSeguirDia} al día y ${i.maxSeguirHora} por hora, en tandas de ${i.tamanoTanda} con ${i.minutosEntreTandas} min de pausa. Respuestas automáticas a comentarios: ${i.maxComentariosDia} al día.</p>`;
  return "";
}

async function pintarConfig() {
  if (!estado || !estado.config) return;
  if (!refConfig) { try { refConfig = await api("/api/config"); } catch { return; } }
  const { recomendada, limites } = refConfig;
  for (const seccion of ["publicacion", "interaccion", "vigia"]) {
    $("#campos-" + seccion).innerHTML = CAMPOS_CONFIG[seccion].map(([campo, nombre, tipo]) => {
      const lim = limites[seccion][campo];
      const rango = lim ? ` min="${lim[0]}" max="${lim[1]}" step="1"` : "";
      return `<label>${nombre}
        <input type="${tipo}" data-config="${seccion}.${campo}" value="${estado.config[seccion][campo]}"${rango} required>
        <small>Recomendado: ${recomendada[seccion][campo]}${lim ? ` · permitido ${lim[0]}–${lim[1]}` : ""}</small></label>`;
    }).join("");
  }
  const cr = estado.config.crecimiento || { competidores: [], rubros: [] };
  $("#cfg-competidores").value = cr.competidores.map((u) => "@" + u).join("\n");
  $("#cfg-rubros").value = cr.rubros.join("\n");
  $("#dias-config").innerHTML = DIAS.map((d, n) => `<label class="dia"><input type="checkbox" data-dia="${n}" ${estado.config.publicacion.dias.includes(n) ? "checked" : ""}>${d}</label>`).join("");
}

function leerConfig() {
  const config = { publicacion: {}, interaccion: {}, vigia: {} };
  document.querySelectorAll("[data-config]").forEach((inp) => {
    const [seccion, campo] = inp.dataset.config.split(".");
    config[seccion][campo] = inp.type === "number" ? Number(inp.value) : inp.value;
  });
  config.publicacion.dias = [...document.querySelectorAll("[data-dia]:checked")].map((c) => Number(c.dataset.dia));
  config.crecimiento = { competidores: $("#cfg-competidores").value, rubros: $("#cfg-rubros").value };
  return config;
}

function mostrarResultadoConfig(r, okTxt) {
  const lista = (xs) => `<ul>${xs.map((x) => `<li>${x}</li>`).join("")}</ul>`;
  $("#resultado-config").innerHTML = r.ok
    ? `<p class="ok-config">✓ ${okTxt}</p>${r.avisos && r.avisos.length ? `<p class="aviso-config">Ojo, quedó sobre lo recomendado:</p>${lista(r.avisos)}` : ""}`
    : `<p class="error-config">No se guardó:</p>${lista(r.errores || [r.error || "error desconocido"])}`;
}

$("#form-config").addEventListener("submit", async (e) => {
  e.preventDefault();
  let r;
  try {
    const resp = await fetch("/api/config", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ config: leerConfig() }) });
    r = await resp.json();
  } catch { r = { ok: false, errores: ["error de red"] }; }
  if (r.ok) { estado.config = r.config; pintarConfig(); }
  mostrarResultadoConfig(r, "Configuración guardada.");
});

$("#btn-restaurar-config").addEventListener("click", async () => {
  let r;
  try { r = await api("/api/config", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion: "restaurar" }) }); }
  catch { r = { ok: false, errores: ["error de red"] }; }
  if (r.ok) { estado.config = r.config; pintarConfig(); }
  mostrarResultadoConfig(r, "Se restauraron los valores recomendados.");
});

/* ---------- Oficina isométrica: montaje, modo de vista y refresco ---------- */
// Si la API no responde, los avatares conocidos (último estado recibido)
// esperan en la zona de descanso, sin pantalla de error.
function oficinaSinConexion() {
  if (!window.OficinaIso) return;
  let agentes = estado && estado.agentes;
  if (!agentes) { try { agentes = JSON.parse(localStorage.getItem("oficina-agentes") || "[]"); } catch { agentes = []; } }
  OficinaIso.actualizar(agentes, { sinConexion: true });
}

if (window.OficinaIso) {
  OficinaIso.montar($("#lienzo-oficina"), { alElegir: (id) => { if (estado) verAgente(id); } });
}
document.querySelectorAll("[data-modo]").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll("[data-modo]").forEach((x) => x.classList.toggle("activo", x === b));
  $("#oficina-iso").classList.toggle("oculto", b.dataset.modo !== "iso");
  $("#oficina").classList.toggle("oculto", b.dataset.modo !== "lista");
}));

// Refresco periódico mientras la Oficina está a la vista.
const REFRESCO_OFICINA_MS = 15000;
setInterval(async () => {
  if (document.hidden || $("#vista-oficina").classList.contains("oculto") || !$("#login").classList.contains("oculto")) return;
  try {
    estado = await api("/api/estado");
    pintar();
  } catch (e) {
    if (!String(e.message).includes("401")) oficinaSinConexion();
  }
}, REFRESCO_OFICINA_MS);

cargar();

/* ---------- Pestaña Errores ---------- */
let listaErrores = [];
const NOMBRE_ORIGEN = { servidor: "Servidor", cron: "Orquestador (lunes)", verificacion: "Verificación de APIs", panel: "Panel", cola: "Cola", gemini: "Gemini", archivo: "Archivo de imágenes" };
async function cargarErrores() {
  try { listaErrores = await api("/api/errores"); } catch { $("#lista-errores").innerHTML = "<p>No se pudo cargar el registro de errores.</p>"; return; }
  pintarErrores();
}
function pintarErrores() {
  const filtro = $("#filtro-errores").value;
  const lista = listaErrores.filter((e) => !filtro || e.origen === filtro);
  const dia = Date.now() - 24 * 3600 * 1000;
  const recientes = listaErrores.filter((e) => new Date(/Z$/.test(e.fecha) ? e.fecha : e.fecha.replace(" ", "T") + "Z").getTime() > dia).length;
  $("#badge-errores").textContent = recientes || "";
  $("#info-errores").textContent = `${lista.length} de ${listaErrores.length} errores · ${recientes} en las últimas 24 h`;
  $("#lista-errores").innerHTML = lista.length ? lista.map((e) => `
    <details class="error-item">
      <summary><span class="error-fecha">${fechaCorta(e.fecha)}</span><span class="chip rechazado">${NOMBRE_ORIGEN[e.origen] || e.origen}</span>
        <span class="error-msg">${escaparHtml(e.mensaje)}</span></summary>
      ${e.ruta ? `<p class="via">Dónde: ${escaparHtml(e.ruta)}</p>` : ""}
      ${e.detalle ? `<pre>${escaparHtml(e.detalle)}</pre>` : '<p class="ayuda">Sin más detalle.</p>'}
    </details>`).join("") : '<div class="vacio">Sin errores registrados. Todo funciona.</div>';
}
$("#filtro-errores").addEventListener("change", pintarErrores);
$("#btn-actualizar-errores").addEventListener("click", cargarErrores);
$("#btn-borrar-errores").addEventListener("click", async () => {
  if (!listaErrores.length || !confirm(`¿Borrar los ${listaErrores.length} errores del registro? No se puede deshacer.`)) return;
  try { await api("/api/errores/borrar", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }); } catch {}
  await cargarErrores();
});

/* ---------- Probar imagen con Gemini ---------- */
function promptMarca() {
  const dis = estado.agentes.find((a) => a.id === "disenador");
  const extra = dis && dis.instrucciones ? " Instrucciones del Diseñador: " + dis.instrucciones : "";
  return ((estado.promptPruebaImagen || "") + extra).slice(0, 1500);
}
function abrirPruebaImagen() {
  if (!$("#pi-prompt").value.trim()) $("#pi-prompt").value = promptMarca();
  $("#pi-estado").textContent = "";
  $("#prueba-imagen").classList.remove("oculto");
}
async function generarPruebaImagen() {
  const btn = $("#pi-generar");
  btn.disabled = true;
  $("#pi-estado").textContent = "Generando… puede tardar hasta un minuto.";
  $("#pi-resultado").innerHTML = "";
  try {
    const r = await fetch("/api/gemini/probar-imagen", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: $("#pi-prompt").value }) });
    if (r.status === 401) { mostrarLogin(); return; }
    const d = await r.json().catch(() => ({ ok: false, error: "respuesta inválida del servidor" }));
    if (!d.ok) {
      $("#pi-estado").textContent = "";
      $("#pi-resultado").innerHTML = `<p class="motivo">${escaparHtml(d.error || "No se pudo generar")}</p>${r.status === 502 ? '<p class="ayuda">Quedó registrado en la pestaña Errores.</p>' : ""}`;
      return;
    }
    $("#pi-estado").textContent = `Listo en ${d.segundos} s con ${d.modelo}.`;
    $("#pi-resultado").innerHTML = `<img class="pi-img" src="data:${escaparHtml(d.mime)};base64,${d.imagen}" alt="Imagen de prueba generada con Gemini">
      <p class="ayuda">Imagen de prueba: no se guarda. Para conservarla, clic derecho → Guardar imagen.</p>`;
  } catch {
    $("#pi-resultado").innerHTML = '<p class="motivo">Sin conexión con el servidor.</p>';
  } finally {
    btn.disabled = false;
  }
}
$("#pi-generar").addEventListener("click", generarPruebaImagen);
$("#pi-restaurar").addEventListener("click", () => { $("#pi-prompt").value = promptMarca(); });

/* ---------- Pestaña Log ---------- */
const TXT_TIPO_LOG = { cambio: "cambio", error: "error", publicacion: "publicación", sistema: "ronda programada", sesion: "sesión" };
const CHIP_TIPO_LOG = { cambio: "en_cola", error: "rechazado", publicacion: "publicado", sistema: "sin_tareas", sesion: "esperando_aprobacion" };
let registrosLog = [];
async function cargarLog() {
  const tipo = $("#log-tipo").value;
  try {
    const d = await api("/api/log?limite=500" + (tipo ? "&tipo=" + encodeURIComponent(tipo) : ""));
    registrosLog = d.registros;
  } catch { return; }
  const detalle = (txt) => {
    if (!txt) return "";
    let bonito = txt;
    try { bonito = JSON.stringify(JSON.parse(txt), null, 2); } catch {}
    return `<details><summary>ver detalle</summary><pre class="prompt-agente">${escaparHtml(bonito)}</pre></details>`;
  };
  $("#tabla-log").innerHTML = registrosLog.length
    ? `<thead><tr><th>Fecha</th><th>Tipo</th><th>Origen</th><th>Qué pasó</th></tr></thead><tbody>` +
      registrosLog.map((r) => `<tr><td>${fechaCorta(r.fecha)}</td><td><span class="chip ${CHIP_TIPO_LOG[r.tipo] || ""}">${TXT_TIPO_LOG[r.tipo] || escaparHtml(r.tipo)}</span></td>
        <td>${escaparHtml(r.origen || "—")}</td><td>${escaparHtml(r.accion)}${r.estado ? ` <span class="ayuda">(${r.estado})</span>` : ""}${detalle(r.detalle)}</td></tr>`).join("") + "</tbody>"
    : '<tbody><tr><td class="ayuda">Todavía no hay registros.</td></tr></tbody>';
}
$("#log-tipo").addEventListener("change", cargarLog);
$("#btn-log-actualizar").addEventListener("click", cargarLog);
$("#btn-log-descargar").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(registrosLog, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "log-solvatek-" + new Date().toISOString().slice(0, 10) + ".json";
  a.click();
  URL.revokeObjectURL(a.href);
});

/* ---------- Log: descargar en zip y recién después borrar ---------- */
// Zip sin compresión (método «store»), armado en el navegador.
const TABLA_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function armarZip(archivos) {
  const enc = new TextEncoder(), partes = [], central = [];
  let offset = 0;
  const ahora = new Date();
  const hora = (ahora.getHours() << 11) | (ahora.getMinutes() << 5) | (ahora.getSeconds() >> 1);
  const fecha = ((ahora.getFullYear() - 1980) << 9) | ((ahora.getMonth() + 1) << 5) | ahora.getDate();
  for (const { nombre, texto } of archivos) {
    const n = enc.encode(nombre), datos = enc.encode(texto), crc = crc32(datos);
    const local = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, hora, 2], [12, fecha, 2], [14, crc, 4], [18, datos.length, 4], [22, datos.length, 4], [26, n.length, 2], [28, 0, 2]]
      .forEach(([o, v, l]) => (l === 4 ? local.setUint32(o, v, true) : local.setUint16(o, v, true)));
    const cab = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, hora, 2], [14, fecha, 2], [16, crc, 4], [20, datos.length, 4], [24, datos.length, 4], [28, n.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, offset, 4]]
      .forEach(([o, v, l]) => (l === 4 ? cab.setUint32(o, v, true) : cab.setUint16(o, v, true)));
    partes.push(new Uint8Array(local.buffer), n, datos);
    central.push(new Uint8Array(cab.buffer), n);
    offset += 30 + n.length + datos.length;
  }
  const tamCentral = central.reduce((s, p) => s + p.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, archivos.length, 2], [10, archivos.length, 2], [12, tamCentral, 4], [16, offset, 4], [20, 0, 2]]
    .forEach(([o, v, l]) => (l === 4 ? fin.setUint32(o, v, true) : fin.setUint16(o, v, true)));
  return new Blob([...partes, ...central, new Uint8Array(fin.buffer)], { type: "application/zip" });
}
const csvLog = (filas) => {
  const campos = ["id", "fecha", "tipo", "origen", "accion", "detalle", "estado"];
  const celda = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [campos.join(","), ...filas.map((f) => campos.map((c) => celda(f[c])).join(","))].join("\r\n");
};
$("#btn-log-borrar").addEventListener("click", async () => {
  const caja = $("#resultado-log"), btn = $("#btn-log-borrar");
  btn.disabled = true;
  try {
    const d = await api("/api/log/exportar");
    if (!d.registros.length) { caja.textContent = "El log está vacío: no hay nada que borrar."; return; }
    if (!confirm(`Se descargará un zip con los ${d.registros.length} registros del log (JSON y CSV) y después se borrarán para siempre de Cloudflare. No se puede deshacer. ¿Continuar?`)) return;
    const dia = new Date().toISOString().slice(0, 10);
    const zip = armarZip([
      { nombre: `log-solvatek-${dia}.json`, texto: JSON.stringify(d.registros, null, 2) },
      { nombre: `log-solvatek-${dia}.csv`, texto: "\ufeff" + csvLog(d.registros) },
    ]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(zip);
    a.download = `log-solvatek-${dia}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    // El zip ya se entregó al navegador: recién ahora se borra lo descargado.
    const r = await api("/api/log/borrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ hastaId: d.hastaId }) });
    caja.textContent = `Descargado log-solvatek-${dia}.zip y borrados ${r.borrados} registros.`;
    await cargarLog();
  } catch (err) {
    caja.textContent = "No se pudo: " + err.message + ". No se borró nada que no se haya descargado.";
  } finally {
    btn.disabled = false;
  }
});

/* ---------- Pestaña Agentes: prompts, instrucciones y pausa ---------- */
let prompts = null;
let agenteElegido = null;
async function cargarPrompts() {
  try { prompts = await api("/api/agentes/prompts"); } catch { return; }
  pintarPrompts();
}
// Prompts del agente: el original y los guardados; uno está en uso.
// Arriba se elige cuál usa; los guardados se editan en su lugar.
function opcionesPrompt(a) {
  const original = { id: "original", nombre: "Original", texto: a.promptBase, creado: null };
  const opciones = [original, ...a.versiones];
  const enUso = opciones.find((o) => o.id === a.promptActivo) || original;
  const borrador = (v) => borradorVersion[a.id + ":" + v.id] || {};
  return `
    <h4>Prompt de instrucción</h4>
    <div class="selector-prompt">
      <label for="sel-prompt">Prompt que usa este agente</label>
      <div class="fila-instrucciones">
        <select id="sel-prompt">${opciones.map((o) => `<option value="${o.id}" ${o.id === enUso.id ? "selected" : ""}>${escaparHtml(o.nombre)}${o.id === enUso.id ? " — en uso" : ""}</option>`).join("")}</select>
        <button class="btn-conector" data-usar-seleccionado="${a.id}">Usar el seleccionado</button>
      </div>
      <p>En uso ahora: <span class="chip ${enUso.id === "original" ? "sin_tareas" : "aprobado"}">${escaparHtml(enUso.nombre)}</span></p>
      <span id="resultado-uso-prompt" role="status" class="ayuda"></span>
    </div>
    <details class="opcion-prompt ${enUso.id === "original" ? "en-uso" : ""}">
      <summary><strong>Original</strong> ${enUso.id === "original" ? '<span class="chip aprobado">en uso</span>' : ""}<span class="via">${original.texto.length} caracteres · no se edita</span></summary>
      <pre class="prompt-agente">${escaparHtml(original.texto)}</pre>
      <div class="fila-instrucciones"><button class="btn-conector" data-partir-prompt="original">Escribir uno nuevo a partir de este</button></div>
    </details>
    <h4>Prompts guardados (${a.versiones.length})</h4>
    ${a.versiones.length ? `<div class="opciones-prompt">${a.versiones.map((v) => `
      <div class="opcion-prompt ${v.id === enUso.id ? "en-uso" : ""}" data-version="${v.id}">
        <div class="cabeza-version">
          <input class="campo-nombre-prompt" data-editar-nombre="${v.id}" maxlength="60" value="${escaparHtml(borrador(v).nombre ?? v.nombre)}" aria-label="Nombre del prompt">
          ${v.id === enUso.id ? '<span class="chip aprobado">en uso</span>' : ""}
          <span class="via">guardado ${fechaCorta(v.creado)}${v.editado ? " · editado " + fechaCorta(v.editado) : ""}</span>
        </div>
        <textarea class="prompt-agente" data-editar-texto="${v.id}" maxlength="${prompts.maxPrompt}" rows="8" aria-label="Texto del prompt ${escaparHtml(v.nombre)}">${escaparHtml(borrador(v).texto ?? v.texto)}</textarea>
        <div class="fila-instrucciones">
          <button class="btn-conector" data-guardar-edicion="${v.id}" data-agente="${a.id}">Guardar cambios</button>
          ${v.id === enUso.id ? "" : `<button class="btn-conector" data-usar-prompt="${v.id}" data-agente="${a.id}">Usar este</button>`}
          ${v.id === enUso.id ? "" : `<button class="btn-conector" data-borrar-prompt="${v.id}" data-agente="${a.id}">Borrar</button>`}
          <span class="ayuda" role="status" data-resultado-version="${v.id}"></span>
        </div>
      </div>`).join("")}</div>` : `<p class="ayuda">Aún no hay prompts guardados para este agente: crea uno abajo.</p>`}
    <h4>Prompt nuevo</h4>
    <input id="nombre-prompt" class="campo-nombre-prompt" maxlength="60" placeholder="Nombre (ej.: Tono más cercano)">
    <textarea id="prompt-editable" class="prompt-agente" maxlength="${prompts.maxPrompt}" rows="12" placeholder="Escribe el prompt o parte del original con «Escribir uno nuevo a partir de este».">${escaparHtml(textoBorrador[a.id] ?? enUso.texto)}</textarea>
    <div class="fila-instrucciones">
      <label class="ayuda"><input type="checkbox" id="usar-al-guardar"> Usarlo apenas lo guarde</label>
      <button class="btn-conector" data-guardar-prompt-base="${a.id}">Guardar prompt nuevo</button>
      <span id="resultado-prompt-base" role="status" class="ayuda"></span>
    </div>`;
}
const textoBorrador = {};
const borradorVersion = {};
// Lo que se está escribiendo no se pierde al repintar la ficha.
document.addEventListener("input", (e) => {
  if (!agenteElegido) return;
  if (e.target.id === "prompt-editable") textoBorrador[agenteElegido] = e.target.value;
  const v = e.target.dataset.editarTexto || e.target.dataset.editarNombre;
  if (v) (borradorVersion[agenteElegido + ":" + v] ||= {})[e.target.dataset.editarTexto ? "texto" : "nombre"] = e.target.value;
});

function pintarPrompts() {
  if (!prompts) return;
  $("#lista-agentes-prompts").innerHTML = prompts.agentes.map((a) => `
    <button class="tarjeta-agente-prompt ${a.id === agenteElegido ? "activa" : ""}" data-elegir-agente="${a.id}" style="--zc:${colorZona(a.zona)}">
      <span class="avatar">${iniciales(a.nombre)}</span>
      <span><strong>${escaparHtml(a.nombre)}</strong><br><span class="via">${escaparHtml(a.rol)}</span></span>
      <span class="chip ${a.pausado ? "pausado" : a.estado}">${a.pausado ? "en pausa" : escaparHtml(TXT_ESTADO[a.estado] || a.estado)}</span>
    </button>`).join("");
  const a = prompts.agentes.find((x) => x.id === agenteElegido);
  if (!a) return;
  const ag = estado.agentes.find((x) => x.id === a.id) || {};
  $("#ficha-agente").innerHTML = `
    <h3>${escaparHtml(a.nombre)} <span class="chip ${a.pausado ? "pausado" : a.estado}">${a.pausado ? "en pausa" : escaparHtml(TXT_ESTADO[a.estado] || a.estado)}</span></h3>
    <div class="fila-instrucciones">
      ${a.deshabilitado ? `<span class="ayuda">Deshabilitado: solo se activa por orden expresa de Carlos.</span>` : ""}<button class="btn-conector${a.deshabilitado ? " oculto" : ""}" data-pausar-agente="${a.id}" data-pausar="${a.pausado ? "0" : "1"}">${a.pausado ? "▶ Reanudar agente" : "⏸ Pausar agente"}</button>
      <span id="resultado-pausa-agente" role="status" class="ayuda"></span>
    </div>
    <h4>Cómo trabaja</h4>
    <p>${escaparHtml(ag.resumen || a.rol)}</p>
    ${ag.aplica ? `<p><strong>Qué aplica:</strong> ${escaparHtml(ag.aplica)}</p>` : ""}
    ${ag.vuelve ? `<p><strong>Vuelve a trabajar:</strong> ${escaparHtml(ag.vuelve.texto)}</p>` : ""}
    ${ag.enEspera ? `<p class="aviso-espera">⏸ ${escaparHtml(ag.enEspera)}</p>` : ""}
    ${trabajaCon(ag)}
    ${opcionesPrompt(a)}
    ${a.promptReal ? `<h4>Prompt real que envía al generador de imágenes (ejemplo con un tema de la semana)</h4><pre class="prompt-agente">${escaparHtml(a.promptReal)}</pre>` : ""}
    <h4>Tus instrucciones para este agente</h4>
    <textarea id="instrucciones-prompt" maxlength="${prompts.maxInstrucciones}" rows="6" placeholder="Ej.: más directo, ejemplos de pymes de Concón, evitar tecnicismos…">${escaparHtml(a.instrucciones)}</textarea>
    <div class="fila-instrucciones">
      <button class="btn-conector" data-guardar-prompt="${a.id}">Guardar instrucciones</button>
      <span id="resultado-prompt" role="status" class="ayuda"></span>
    </div>
    <p class="ayuda">${escaparHtml(a.seAplica)}</p>`;
}
document.addEventListener("click", async (e) => {
  const elegir = e.target.closest("[data-elegir-agente]");
  if (elegir) {
    agenteElegido = elegir.dataset.elegirAgente;
    pintarPrompts();
    // En el teléfono la ficha queda bajo la lista: se lleva a la vista.
    if (window.matchMedia("(max-width: 760px)").matches) $("#ficha-agente").scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  const enviarPrompt = async (ruta, cuerpo) => {
    const r = await fetch(ruta, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "no se pudo");
    return d;
  };
  const pb = e.target.closest("[data-guardar-prompt-base]");
  if (pb) {
    const id = pb.dataset.guardarPromptBase;
    $("#resultado-prompt-base").textContent = "Guardando…";
    try {
      const usarYa = $("#usar-al-guardar").checked;
      await enviarPrompt("/api/agente/prompt", { id, texto: $("#prompt-editable").value, nombre: $("#nombre-prompt").value, usar: usarYa });
      delete textoBorrador[id];
      await cargarPrompts();
      $("#resultado-uso-prompt").textContent = usarYa ? "Prompt nuevo guardado y en uso." : "Prompt nuevo guardado. Para usarlo, elígelo arriba y pulsa «Usar el seleccionado».";
    } catch (err) { $("#resultado-prompt-base").textContent = "No se guardó: " + err.message + "."; }
    return;
  }
  const sel = e.target.closest("[data-usar-seleccionado]");
  if (sel) {
    try {
      await enviarPrompt("/api/agente/prompt/usar", { id: sel.dataset.usarSeleccionado, version: $("#sel-prompt").value });
      await cargarPrompts();
      $("#resultado-uso-prompt").textContent = "Listo: ese es ahora el prompt en uso.";
    } catch (err) { $("#resultado-uso-prompt").textContent = "No se pudo: " + err.message + "."; }
    return;
  }
  const ed = e.target.closest("[data-guardar-edicion]");
  if (ed) {
    const v = ed.dataset.guardarEdicion, ag = ed.dataset.agente;
    const caja = () => document.querySelector(`[data-resultado-version="${v}"]`);
    caja().textContent = "Guardando…";
    try {
      await enviarPrompt("/api/agente/prompt/editar", { id: ag, version: v, texto: document.querySelector(`[data-editar-texto="${v}"]`).value, nombre: document.querySelector(`[data-editar-nombre="${v}"]`).value });
      delete borradorVersion[ag + ":" + v];
      await cargarPrompts();
      caja().textContent = "Cambios guardados.";
    } catch (err) { caja().textContent = "No se guardó: " + err.message + "."; }
    return;
  }
  const usar = e.target.closest("[data-usar-prompt], [data-borrar-prompt]");
  if (usar) {
    const borrar = !!usar.dataset.borrarPrompt;
    const version = usar.dataset.usarPrompt || usar.dataset.borrarPrompt;
    if (borrar && !confirm("¿Borrar este prompt guardado? No se puede recuperar.")) return;
    try {
      await enviarPrompt(borrar ? "/api/agente/prompt/borrar" : "/api/agente/prompt/usar", { id: usar.dataset.agente, version });
      await cargarPrompts();
      $("#resultado-uso-prompt").textContent = borrar ? "Prompt borrado." : "Listo: ese es ahora el prompt en uso.";
    } catch (err) { $("#resultado-uso-prompt").textContent = "No se pudo: " + err.message + "."; }
    return;
  }
  const partir = e.target.closest("[data-partir-prompt]");
  if (partir) {
    const a = prompts.agentes.find((x) => x.id === agenteElegido);
    const o = partir.dataset.partirPrompt === "original" ? { texto: a.promptBase } : a.versiones.find((x) => x.id === partir.dataset.partirPrompt);
    $("#prompt-editable").value = o.texto;
    $("#prompt-editable").focus();
    return;
  }
  const g = e.target.closest("[data-guardar-prompt]");
  if (!g) return;
  const id = g.dataset.guardarPrompt;
  $("#resultado-prompt").textContent = "Guardando…";
  try {
    await api("/api/agente/instrucciones", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, texto: $("#instrucciones-prompt").value }) });
    await cargarPrompts();
    $("#resultado-prompt").textContent = "Guardado.";
  } catch { $("#resultado-prompt").textContent = "No se pudo guardar."; }
});

/* ---------- Pausar o reanudar un agente ---------- */
async function pausarAgente(id, pausar) {
  const caja = $("#resultado-pausa-agente");
  if (caja) caja.textContent = pausar ? "Pausando…" : "Reanudando…";
  let d;
  try {
    d = await api("/api/agente/pausa", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, pausar }) });
  } catch { d = { ok: false, error: "sin conexión con el servidor" }; }
  await cargar();
  if (vistaActual === "agentes") await cargarPrompts();
  else verAgente(id);
  const caja2 = $("#resultado-pausa-agente");
  if (caja2) caja2.textContent = d.ok ? (pausar ? "Listo: el agente quedó en pausa." : "Listo: el agente volvió a trabajar.") : "No se pudo: " + d.error;
}

/* ---------- Limpiar el trabajo de un agente y empezar de nuevo ---------- */
async function reiniciarAgente(id) {
  const a = estado.agentes.find((x) => x.id === id);
  if (!confirm(`¿Limpiar el trabajo de ${a ? a.nombre : id} de esta semana y que empiece de nuevo? Sus rechazos y avances se pierden; lo publicado y el historial se conservan.`)) return;
  const caja = $("#resultado-reinicio");
  if (caja) caja.textContent = "Reiniciando…";
  let d;
  try {
    const r = await fetch("/api/agente/reiniciar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    if (r.status === 401) { mostrarLogin(); return; }
    d = await r.json();
  } catch { d = { ok: false, error: "sin conexión con el servidor" }; }
  await cargar();
  verAgente(id);
  const msg = d.ok
    ? `Listo: ${d.reiniciados} trabajo(s) empezaron de nuevo${d.postsVueltos ? `, ${d.postsVueltos} post(s) vuelven a esperar tu aprobación` : ""}${d.conservados ? `, ${d.conservados} publicado(s) se conservan` : ""}.${d.pausado ? " El sistema está en pausa: avanzarán al reanudar." : ""}`
    : "No se pudo: " + d.error;
  $("#resultado-reinicio").textContent = msg;
}

document.addEventListener("click", (e) => {
  if (e.target.closest("[data-probar-imagen]")) { abrirPruebaImagen(); return; }
  if (e.target.closest("[data-cerrar-pi]") || e.target.id === "prueba-imagen") { $("#prueba-imagen").classList.add("oculto"); return; }
  const r = e.target.closest("[data-reiniciar-agente]");
  if (r) reiniciarAgente(r.dataset.reiniciarAgente);
  const p = e.target.closest("[data-pausar-agente]");
  if (p) pausarAgente(p.dataset.pausarAgente, p.dataset.pausar === "1");
});

/* ---------- Pestaña Prospectos: seguidores de la competencia ---------- */
let seguidores = null;
const segElegidos = new Set();
const RED_TXT = { instagram: "Instagram", facebook: "Facebook" };
function enlacePerfil(s) {
  if (s.red === "instagram") return `https://www.instagram.com/${encodeURIComponent(s.usuario)}/`;
  return /^\d+$/.test(s.usuario) ? `https://www.facebook.com/profile.php?id=${s.usuario}` : `https://www.facebook.com/${encodeURIComponent(s.usuario)}`;
}
async function cargarSeguidores() {
  try { seguidores = await api("/api/seguidores"); } catch { return; }
  pintarSeguidores();
}
function pintarSeguidores() {
  if (!seguidores) return;
  const { lista, seguidos, topes, maximo } = seguidores;
  const pendientes = lista.filter((s) => s.estado === "pendiente").length;
  $("#badge-prospectos").textContent = pendientes || "";
  const lleno = seguidos.hoy >= topes.dia || seguidos.hora >= topes.hora;
  $("#topes-seguidores").innerHTML = `Hoy seguiste <strong>${seguidos.hoy}</strong> de ${topes.dia} y en la última hora <strong>${seguidos.hora}</strong> de ${topes.hora}. Sigue en tandas de ${topes.tanda} con ${topes.minutosEntreTandas} min de pausa entre tandas.${lleno ? ' <strong class="error-config">Llegaste al tope: para por ahora.</strong>' : ""}`;
  const cr = (estado && estado.config && estado.config.crecimiento) || { competidores: [], rubros: [] };
  $("#competidores-prospectos").innerHTML = (cr.competidores.length
    ? `<ul>${cr.competidores.map((u) => `<li><strong>@${escaparHtml(u)}</strong> — <a href="https://www.instagram.com/${encodeURIComponent(u)}/" target="_blank" rel="noopener noreferrer">abrir perfil</a> · <a href="https://www.instagram.com/${encodeURIComponent(u)}/followers/" target="_blank" rel="noopener noreferrer">ver seguidores</a> · <button type="button" class="btn-enlace" data-usar-origen="${escaparHtml(u)}">usar como origen</button></li>`).join("")}</ul>`
    : '<p class="ayuda">Aún no hay competidores: agrégalos en Configuración.</p>') +
    (cr.rubros.length ? `<p class="ayuda">Buscar más competidores: ${cr.rubros.map((r) => `<a href="https://www.google.com/search?q=${encodeURIComponent('site:instagram.com "' + r + '" Chile')}" target="_blank" rel="noopener noreferrer">${escaparHtml(r)}</a>`).join(" · ")}</p>` : "");
  const filtro = $("#seg-filtro").value;
  const vista = lista.filter((s) => !filtro || s.estado === filtro).slice().reverse();
  $("#info-seguidores").textContent = `${vista.length} cuenta(s) · ${lista.length} de ${maximo} en total · ${pendientes} pendiente(s)`;
  for (const k of [...segElegidos]) if (!lista.some((s) => s.red + ":" + s.usuario === k)) segElegidos.delete(k);
  $("#tabla-seguidores").innerHTML = vista.length ? `
    <thead><tr><th><input type="checkbox" id="seg-todos" aria-label="Elegir todas"></th><th>Cuenta</th><th>Red</th><th>Competidor</th><th>Agregada</th><th>Estado</th></tr></thead>
    <tbody>${vista.map((s) => { const k = s.red + ":" + s.usuario; return `<tr>
      <td><input type="checkbox" data-seg="${escaparHtml(k)}" ${segElegidos.has(k) ? "checked" : ""}></td>
      <td><a href="${enlacePerfil(s)}" target="_blank" rel="noopener noreferrer">@${escaparHtml(s.usuario)}</a></td>
      <td>${RED_TXT[s.red] || escaparHtml(s.red)}</td>
      <td>${s.origen ? "@" + escaparHtml(s.origen) : "—"}</td>
      <td>${fechaCorta(s.agregado)}</td>
      <td><span class="chip ${s.estado === "seguido" ? "aprobado" : s.estado === "descartado" ? "rechazado" : "en_cola"}">${escaparHtml(s.estado)}</span></td></tr>`; }).join("")}</tbody>`
    : `<tbody><tr><td class="ayuda">No hay cuentas en esta vista.</td></tr></tbody>`;
  for (const b of ["#seg-marcar-seguido", "#seg-marcar-descartado", "#seg-marcar-pendiente", "#seg-borrar"]) $(b).disabled = !segElegidos.size;
}
$("#seg-filtro").addEventListener("change", pintarSeguidores);
document.addEventListener("click", (e) => {
  const o = e.target.closest("[data-usar-origen]");
  if (!o) return;
  $("#seg-origen").value = o.dataset.usarOrigen;
  $("#seg-texto").focus();
});
document.addEventListener("change", (e) => {
  if (e.target.dataset && e.target.dataset.seg) {
    e.target.checked ? segElegidos.add(e.target.dataset.seg) : segElegidos.delete(e.target.dataset.seg);
    pintarSeguidores();
  } else if (e.target.id === "seg-todos") {
    document.querySelectorAll("[data-seg]").forEach((c) => (e.target.checked ? segElegidos.add(c.dataset.seg) : segElegidos.delete(c.dataset.seg)));
    pintarSeguidores();
  }
});
async function postSeguidores(ruta, cuerpo) {
  const r = await fetch(ruta, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "no se pudo");
  return d;
}
$("#form-seguidores").addEventListener("submit", async (e) => {
  e.preventDefault();
  const caja = $("#resultado-seguidores");
  caja.textContent = "Guardando…";
  try {
    const d = await postSeguidores("/api/seguidores/agregar", { red: $("#seg-red").value, origen: $("#seg-origen").value, texto: $("#seg-texto").value });
    $("#seg-texto").value = "";
    caja.textContent = `${d.agregadas} nueva(s)` + (d.repetidas ? `, ${d.repetidas} ya estaban` : "") + (d.totalIgnoradas ? `, ${d.totalIgnoradas} línea(s) ignoradas (no parecen cuentas)` : "") + (d.sinEspacio ? `, ${d.sinEspacio} no cupieron: la lista está llena` : "") + ".";
    await cargarSeguidores();
  } catch (err) { caja.textContent = "No se agregó: " + err.message + "."; }
});
async function cambiarSeguidores(ruta, extra, okTxt) {
  const caja = $("#resultado-seguidores");
  try {
    const d = await postSeguidores(ruta, { claves: [...segElegidos], ...extra });
    segElegidos.clear();
    caja.textContent = okTxt(d) + (d.avisos && d.avisos.length ? " Ojo: " + d.avisos.join("; ") + "." : "");
    await cargarSeguidores();
  } catch (err) { caja.textContent = "No se pudo: " + err.message + "."; }
}
$("#seg-marcar-seguido").addEventListener("click", () => cambiarSeguidores("/api/seguidores/estado", { estado: "seguido" }, (d) => `${d.cambiadas} marcada(s) como seguidas.`));
$("#seg-marcar-descartado").addEventListener("click", () => cambiarSeguidores("/api/seguidores/estado", { estado: "descartado" }, (d) => `${d.cambiadas} descartada(s).`));
$("#seg-marcar-pendiente").addEventListener("click", () => cambiarSeguidores("/api/seguidores/estado", { estado: "pendiente" }, (d) => `${d.cambiadas} de vuelta a pendientes.`));
$("#seg-borrar").addEventListener("click", () => {
  if (!confirm(`¿Borrar ${segElegidos.size} cuenta(s) de la lista? No se puede deshacer.`)) return;
  cambiarSeguidores("/api/seguidores/borrar", {}, (d) => `${d.borradas} borrada(s).`);
});

/* ---------- Vigía: riesgo de bloqueo (Analíticas) ---------- */
const NIVEL_VIGIA = { ok: ["publicado", "Sin riesgo"], atencion: ["esperando_aprobacion", "Atención"], riesgo: ["rechazado", "Riesgo de bloqueo"] };
function pintarVigia(inf) {
  if (!inf) { $("#vigia").innerHTML = '<p class="ayuda">El Vigía aún no revisa la cuenta: pulsa «Revisar la cuenta ahora» (necesita el token de Meta en Conectores).</p>'; return; }
  const c = inf.conteos || {};
  const [clase, txt] = NIVEL_VIGIA[inf.nivel] || NIVEL_VIGIA.ok;
  $("#vigia").innerHTML = `
    <p><span class="chip ${clase}">${txt}</span> <span class="ayuda">revisado ${fechaCorta(inf.fecha)}</span></p>
    <div class="tarjetas">
      <div class="tarjeta"><div class="cifra">${c.postsInstagram24h ?? "—"}</div><div>Posts en Instagram (24 h)</div></div>
      <div class="tarjeta"><div class="cifra">${c.postsInstagram7d ?? "—"}</div><div>Posts en Instagram (7 días)</div></div>
      <div class="tarjeta"><div class="cifra">${c.historiasActivas ?? "—"}</div><div>Historias activas</div></div>
      <div class="tarjeta"><div class="cifra">${c.postsFacebook24h ?? "—"}</div><div>Posts en Facebook (24 h)</div></div>
      <div class="tarjeta"><div class="cifra">${c.comentariosRecibidos7d ?? "—"}</div><div>Comentarios recibidos (7 días)</div></div>
      <div class="tarjeta"><div class="cifra">${c.respuestasHoy ?? "—"}</div><div>Respuestas automáticas hoy</div></div>
      <div class="tarjeta"><div class="cifra">${c.cupoApi && c.cupoApi.total ? c.cupoApi.usada + " / " + c.cupoApi.total : "—"}</div><div>Cupo de publicación de la API (24 h)</div></div>
    </div>
    ${(inf.alertas || []).length ? `<ul>${inf.alertas.map((a) => `<li><span class="chip ${(NIVEL_VIGIA[a.nivel] || [])[0] || ""}">${escaparHtml((NIVEL_VIGIA[a.nivel] || [])[1] || a.nivel)}</span> ${escaparHtml(a.texto)}</li>`).join("")}</ul>` : '<p class="ayuda">Sin alertas: los números están dentro de los topes de Configuración.</p>'}
    ${(inf.posts || []).length ? `<details><summary>Últimos posts de Instagram que leyó</summary><ul>${inf.posts.map((p) => `<li>${fechaCorta(p.fecha)} · ${escaparHtml(p.texto.slice(0, 80))} · ${p.comentarios} comentario(s) ${p.link ? `<a href="${escaparHtml(p.link)}" target="_blank" rel="noopener">ver</a>` : ""}</li>`).join("")}</ul></details>` : ""}`;
}
async function cargarVigia() {
  try { pintarVigia((await api("/api/vigia")).informe); } catch {}
}
$("#btn-vigia").addEventListener("click", async () => {
  const caja = $("#resultado-vigia");
  caja.textContent = "Revisando Instagram y Facebook…";
  try {
    const r = await fetch("/api/vigia/revisar", { method: "POST" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "no se pudo");
    caja.textContent = "Listo.";
    pintarVigia(d.informe);
  } catch (err) { caja.textContent = "No se pudo revisar: " + err.message + "."; }
});

/* ---------- Simulador de producción ---------- */
// Solo el botón simula: arma una semana nueva con el plan de producción y
// el Diseñador genera sus imágenes de verdad, una por una. Nada se publica.
let simulacion = null;
let simulando = false;
function pasosSim(pasos) {
  return `<ol class="sim-pasos">${pasos.map(([quien, que, ok]) => `<li class="${ok === true ? "ok" : ok === false ? "falla" : "pendiente"}"><span>${ok === true ? "✓" : ok === false ? "✗" : "…"}</span> <strong>${escaparHtml(quien)}:</strong> ${escaparHtml(que)}</li>`).join("")}</ol>`;
}
function imagenSim(p, clase) {
  if (p.imagen) return `<img class="${clase}" src="${escaparHtml(p.imagen)}" alt="Pieza simulada">`;
  const txt = p.imagenPendiente ? (simulando ? "El Diseñador está generando esta imagen…" : "Imagen pendiente") : p.errorImagen ? "No se pudo generar: " + p.errorImagen : "Sin imagen";
  return `<div class="${clase} sim-sin-imagen"><p>${escaparHtml(txt)}</p></div>`;
}
const promptSim = (p) => (p.prompt ? `<details><summary>Ver el prompt que recibió el generador</summary><pre class="prompt-agente">${escaparHtml(p.prompt)}</pre></details>` : "");
function pintarSimulador() {
  const d = simulacion;
  if (!d) {
    $("#info-simulador").textContent = "Aún no hay simulaciones. Pulsa «Simular producción».";
    for (const id of ["#sim-agentes", "#sim-posts", "#sim-historias", "#sim-anuncio", "#sim-respuestas"]) $(id).innerHTML = "";
    return;
  }
  $("#info-simulador").textContent = `Simulación n.º ${d.numero || "—"} · semana simulada del ${d.semana} · hecha ${fechaCorta(d.fecha)}${!d.agentes && d.pausado ? " · el sistema está en pausa: en producción hoy no saldría nada" : ""}${d.vigia ? " · Vigía: " + ((NIVEL_VIGIA[d.vigia.nivel] || [])[1] || d.vigia.nivel) : ""}`;
  // Agentes que la simulación activó (solo para ella) y cómo están en producción.
  $("#sim-agentes").innerHTML = d.agentes ? `<div class="sim-agentes"><p><strong>Agentes activados para esta simulación:</strong> ${d.agentes.map((a) => `<span class="chip">${escaparHtml(a.nombre)}${a.enPausa ? " · en pausa en producción" : ""}</span>`).join("")}</p>
    <p>${d.produccionHoy ? "En producción hoy no saldría nada: " + escaparHtml(d.produccionHoy) + ". La simulación muestra lo que se publicaría con estos agentes andando." : "En producción estos agentes están activos: lo que ves es lo que saldría."}${d.vigiaNota ? " " + escaparHtml(d.vigiaNota.charAt(0).toUpperCase() + d.vigiaNota.slice(1)) + "." : ""}</p></div>` : "";
  $("#sim-posts").innerHTML = d.posts.map((p) => `
    <article class="sim-tarjeta" data-sim="${escaparHtml(p.clave)}">
      <div class="sim-ig"><div class="sim-ig-cab"><span class="vp-logo">S</span><strong>solvatek.cl</strong></div>
        ${imagenSim(p, "sim-img-post")}
        <p class="sim-caption"><strong>solvatek.cl</strong> ${escaparHtml(p.caption).replace(/\n/g, "<br>")}</p></div>
      <div class="sim-detalle"><h4>${escaparHtml(p.tema)}</h4><p class="ayuda">Titular en la imagen: «${escaparHtml(p.titular || "")}» · keyword: ${escaparHtml(p.keyword || "—")}</p>${pasosSim(p.pasos)}${promptSim(p)}</div>
    </article>`).join("") || '<p class="ayuda">El plan no trae posts.</p>';
  $("#sim-historias").innerHTML = (d.historiasDelPlan ? '<p class="ayuda">La cola de esta semana se creó antes de que existiera el agente Historias; estas son las del plan semanal.</p>' : "") + d.historias.map((h) => `
    <article class="sim-tarjeta" data-sim="${escaparHtml(h.clave)}">
      <div class="sim-historia">${imagenSim(h, "sim-img-historia")}<div class="sim-historia-cab"><span class="vp-logo">S</span> solvatek.cl</div></div>
      <div class="sim-detalle"><h4>${escaparHtml(h.tema)}</h4><p class="ayuda">Frase en la imagen: «${escaparHtml(h.frase || "")}»</p><p class="ayuda">${escaparHtml(h.encargo || "")}</p>${pasosSim(h.pasos)}${promptSim(h)}</div>
    </article>`).join("") || '<p class="ayuda">El plan no trae historias.</p>';
  const a = d.anuncio;
  $("#sim-anuncio").innerHTML = a ? `
    <article class="sim-tarjeta" data-sim="anuncio">
      <div class="sim-ig"><div class="sim-ig-cab"><span class="vp-logo">S</span><strong>solvatek.cl</strong><span class="ayuda">Patrocinado</span></div>
        ${imagenSim(a, "sim-img-post")}
        <p class="sim-caption">${escaparHtml(a.texto || "")}</p><div class="vp-ad-pie"><strong>${escaparHtml(a.titular || "")}</strong><span class="vp-ad-cta">Enviar WhatsApp</span></div></div>
      <div class="sim-detalle"><h4>${escaparHtml(a.tema)}</h4>${pasosSim(a.pasos)}${promptSim(a)}</div>
    </article>` : '<p class="ayuda">El plan no trae anuncio.</p>';
  $("#sim-respuestas").innerHTML = `<div class="sim-comentarios">${d.respuestas.map((r) => `
    <div class="sim-comentario"><p><strong>@${escaparHtml(r.usuario)}</strong> ${escaparHtml(r.texto)} <span class="chip">${escaparHtml(r.clase)}</span></p>
      <p class="ayuda">${escaparHtml(r.accion)}</p>
      ${r.respuesta ? `<p class="sim-respuesta"><strong>solvatek.cl</strong> ${escaparHtml(r.respuesta)}</p>` : ""}</div>`).join("")}</div>`;
}
const piezasSim = (d) => [...d.posts, ...d.historias, ...(d.anuncio ? [d.anuncio] : [])];
// La pieza actualizada reemplaza a la anterior (así desaparece «pendiente»).
function reemplazarPiezaSim(pieza) {
  if (simulacion.anuncio && simulacion.anuncio.clave === pieza.clave) { simulacion.anuncio = pieza; return; }
  for (const lista of [simulacion.posts, simulacion.historias]) {
    const i = lista.findIndex((p) => p.clave === pieza.clave);
    if (i >= 0) lista[i] = pieza;
  }
}
// Entrar a la pestaña solo muestra la última simulación guardada.
async function cargarSimulador() {
  if (simulando) return;
  try { simulacion = (await api("/api/simulador")).simulacion; } catch { $("#info-simulador").textContent = "No se pudo leer la última simulación."; return; }
  pintarSimulador();
}
async function correrSimulacion() {
  if (simulando) return;
  if (!confirm("Se arma una semana nueva con el plan de producción y el Diseñador genera sus imágenes de verdad con Gemini (cada imagen tiene costo; normalmente entre 4 y 7). Para la simulación se activan los agentes de una semana real (en producción siguen como están). Nada se publica ni se envía a Meta. ¿Simular?")) return;
  const btn = $("#btn-simular");
  simulando = true;
  btn.disabled = true;
  $("#info-simulador").textContent = "Armando la semana…";
  try {
    const r = await fetch("/api/simulador/nueva", { method: "POST" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.error || "HTTP " + r.status);
    simulacion = d.simulacion;
    pintarSimulador();
    const pendientes = piezasSim(simulacion).filter((p) => p.imagenPendiente);
    for (let i = 0; i < pendientes.length; i++) {
      $("#info-simulador").textContent = `Generando imagen ${i + 1} de ${pendientes.length}…`;
      try {
        const ri = await fetch("/api/simulador/imagen", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: pendientes[i].clave }) });
        const di = await ri.json().catch(() => ({}));
        if (di.simulacion) simulacion = di.simulacion;
        else if (di.pieza) reemplazarPiezaSim(di.pieza);
      } catch (err) { reportarError("Simulador: no se pudo generar una imagen", String(err && err.message), "/api/simulador/imagen"); }
      pintarSimulador();
    }
  } catch (err) {
    $("#info-simulador").textContent = "No se pudo simular: " + err.message;
    return;
  } finally {
    simulando = false;
    btn.disabled = false;
  }
  pintarSimulador();
}
$("#btn-simular").addEventListener("click", correrSimulacion);
