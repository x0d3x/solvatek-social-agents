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
  aprobado: "aprobado",
  publicado: "publicado",
  rechazado: "rechazado",
};
const txtTrabajo = (e) => TXT_TRABAJO[e] || e.replaceAll("_", " ");

async function api(ruta, opciones) {
  const r = await fetch(ruta, opciones);
  if (r.status === 401 && ruta !== "/api/login") {
    mostrarLogin();
    throw new Error("401");
  }
  if (!r.ok) throw new Error(ruta + " -> " + r.status);
  return r.json();
}

function mostrarLogin() {
  $("#login").classList.remove("oculto");
  $("#btn-salir").classList.add("oculto");
}

async function cargar() {
  try {
    estado = await api("/api/estado");
  } catch (e) {
    if (String(e.message).includes("401")) return; // login ya visible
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

function pintar() {
  $("#semana").textContent = "Semana del " + estado.semana + " · " + estado.marca;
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
  pintarConectores();
}

function pintarOficina() {
  const zonas = {};
  for (const a of estado.agentes) (zonas[a.zona] ||= []).push(a);
  $("#oficina").innerHTML = Object.entries(zonas).map(([zona, agentes]) => `
    <div class="zona" style="--zc:${colorZona(zona)}"><h3>${zona}</h3><div class="agentes-zona">
      ${agentes.map((a) => `
        <button class="agente est-${a.estado}" data-agente="${a.id}" style="--zc:${colorZona(zona)}">
          <span class="avatar">${iniciales(a.nombre)}</span>
          <span class="quien"><span class="nombre">${a.nombre}</span>
          <span class="estado-txt">${TXT_ESTADO[a.estado] || a.estado}</span></span>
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

/* ---------- Generar imagen de prueba con Gemini ---------- */
$("#btn-generar").addEventListener("click", async () => {
  const btn = $("#btn-generar");
  const caja = $("#resultado-generar");
  btn.disabled = true;
  btn.textContent = "Generando con Gemini…";
  caja.innerHTML = "";
  try {
    const d = await api("/api/generar-imagen", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    if (d.ok) {
      caja.innerHTML = `<div class="verif-item"><span class="marca-ok verif-ok">✓</span><div><strong>Imagen generada</strong><p>Quedó abajo, esperando tu aprobación. Tócala para verla en grande.</p></div></div>`;
      await cargar();
    } else {
      caja.innerHTML = `<div class="verif-item"><span class="marca-ok verif-mal">✗</span><div><strong>No se pudo generar</strong><p>${d.error || "Error desconocido"}${d.status === 429 ? " — el proyecto de la clave sigue sin cuota de imágenes (sin facturación)." : ""}</p></div></div>`;
      await cargar(); // el fallo queda registrado en la tarjeta de Gemini
    }
  } catch {
    caja.innerHTML = "<p>No se pudo generar (¿sesión vencida?).</p>";
  }
  btn.disabled = false;
  btn.textContent = "Generar imagen de prueba con Gemini";
});

/* ---------- Verificación de APIs conectadas ---------- */
$("#btn-verificar").addEventListener("click", async () => {
  const btn = $("#btn-verificar");
  const caja = $("#resultado-verificacion");
  btn.disabled = true;
  btn.textContent = "Verificando…";
  caja.innerHTML = "";
  try {
    const d = await api("/api/verificar", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    caja.innerHTML = d.resultados.map((r) => `
      <div class="verif-item">
        <span class="marca-ok ${r.ok === true ? "verif-ok" : r.ok === false ? "verif-mal" : "verif-na"}">${r.ok === true ? "✓" : r.ok === false ? "✗" : "–"}</span>
        <div><strong>${r.nombre}</strong><p>${r.detalle}</p></div>
      </div>`).join("");
    await cargar(); // las tarjetas de conectores muestran la prueba recién hecha
  } catch {
    caja.innerHTML = "<p>No se pudo verificar (¿sesión vencida?).</p>";
  }
  btn.disabled = false;
  btn.textContent = "Verificar APIs conectadas";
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
    <p><strong>Trabajos esta semana (${mios.length}):</strong></p>
    ${mios.length ? `<ul>${mios.map((t) => `<li>${t.tema || t.tipo} — ${t.detalle}<span class="chip ${t.estado}">${txtTrabajo(t.estado)}</span></li>`).join("")}</ul>` : "<p>Sin trabajos asignados esta semana.</p>"}
    ${a.id === "disenador" && estado.piezas && estado.piezas.length ? `<p><strong>Imágenes generadas (vista previa):</strong></p><div class="miniaturas">${estado.piezas.map((p) => `<img class="img-previa" src="${p.imagen}" alt="${p.tema}" data-txt="${p.tema}">`).join("")}</div><p class="ayuda">Toca una imagen para verla en grande.</p>` : ""}
    <p class="regla">Regla de oro: nadie publica, contacta ni gasta sin tu aprobación.</p>`;
  abrirDetalle();
}

function pintarAprobaciones() {
  const pendientes = estado.trabajos.filter((t) => t.estado === "esperando_aprobacion");
  $("#badge-aprob").textContent = pendientes.length || "";
  // Agrupa por tema: la publicación trae la pieza del Diseñador del mismo tema.
  $("#lista-aprobaciones").innerHTML = pendientes.length ? pendientes.map((t) => {
    const pieza = estado.trabajos.find((x) => x.tema === t.tema && x.tipo === "pieza_imagen");
    const copy = estado.trabajos.find((x) => x.tema === t.tema && x.tipo === "copy");
    return `<article class="pieza">
      <div class="pieza-head"><span class="arroba">@</span>solvatek.cl<span class="chip esperando_aprobacion">esperando aprobación</span></div>
      ${pieza ? `<img class="img-previa" src="${pieza.imagen}" alt="Pieza: ${t.tema}" data-txt="${t.tema} — toca para ampliar">` : ""}
      <div class="pieza-body">
        <h3>${t.tema}</h3>
        <p>${t.detalle}</p>
        ${copy ? `<p>${copy.detalle}</p><p class="tags">${(copy.hashtags || []).map((h) => "#" + h).join(" ")}</p>` : ""}
      </div>
      <div class="acciones">
        <button class="btn-aprobar" data-aprobar="${t.id}">Aprobar y publicar</button>
        <button class="btn-rechazar" data-rechazar="${t.id}">Rechazar</button>
      </div></article>`;
  }).join("") : `<div class="vacio">Nada esperando. La oficina está al día.</div>`;
  document.querySelectorAll("[data-aprobar]").forEach((b) =>
    b.addEventListener("click", async () => { await decidir("/api/aprobar", b.dataset.aprobar); }));
  document.querySelectorAll("[data-rechazar]").forEach((b) =>
    b.addEventListener("click", async () => {
      const motivo = prompt("Motivo del rechazo (queda registrado):") || "";
      await decidir("/api/rechazar", b.dataset.rechazar, motivo);
    }));
}

async function decidir(ruta, id, motivo) {
  const r = await api(ruta, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, motivo }),
  });
  if (!r.ok) alert("No se pudo: " + r.error);
  await cargar();
  cambiarVista("aprobaciones");
}

function pintarCola() {
  $("#tabla-cola").innerHTML = `<tr><th>Agente</th><th>Tipo</th><th>Tema</th><th>Detalle</th><th>Estado</th></tr>` +
    estado.trabajos.map((t) => `<tr>
      <td>${(estado.agentes.find((a) => a.id === t.agente) || {}).nombre || t.agente}</td>
      <td>${t.tipo}</td><td>${t.tema || ""}</td><td>${t.detalle}</td>
      <td><span class="chip ${t.estado}">${txtTrabajo(t.estado)}</span></td></tr>`).join("");
}

function pintarMetricas() {
  const publicados = estado.trabajos.filter((t) => t.estado === "publicado").length;
  const enCurso = estado.trabajos.filter((t) => ["trabajando", "en_cola"].includes(t.estado)).length;
  const tarjetas = [
    ["Trabajos esta semana", estado.trabajos.length],
    ["Publicados (sesión)", publicados],
    ["En curso o en cola", enCurso],
    ["Agentes activos", estado.agentes.filter((a) => a.estado !== "sin_tareas").length + " / " + estado.agentes.length],
  ];
  $("#tarjetas-metricas").innerHTML = tarjetas.map(([nombre, cifra]) =>
    `<div class="tarjeta"><div class="cifra">${cifra}</div><div>${nombre}</div></div>`).join("") +
    `<p class="nota">Los insights reales de Instagram (alcance, seguidores, mejores posts) llegan con la API de Meta en la fase 3; esta vista ya muestra la producción real de la oficina y el análisis de Ads funcional.</p>`;
}

function pintarConectores() {
  $("#lista-conectores").innerHTML = estado.conectores.map((c) => {
    const sinApi = c.desconectado || ["pendiente_secreto", "por_conectar", "sin_verificar"].includes(c.estado);
    const colorChip = ["conectado", "clave_guardada"].includes(c.estado) ? "publicado" : c.estado === "con_error" ? "rechazado" : "esperando_aprobacion";
    return `
    <div class="conector"><div><strong>${c.nombre}</strong><div class="via">${c.via}</div>
    ${c.claveGuardada ? `<div class="via">API guardada ✓ termina en ${c.finClave || "…"} (el resto no se muestra)</div>` : ""}
    ${sinApi ? `<div class="api-clave">
        <input type="password" data-api-input="${c.id}" placeholder="Pega aquí la API de ${c.nombre}" autocomplete="off">
        <button class="btn-conector" data-guardar-api="${c.id}">Guardar API</button>
      </div>` : ""}
    </div>
    <span class="acciones-conector">
      <span class="chip ${colorChip}">${c.estado.replaceAll("_", " ")}</span>
      ${c.claveGuardada ? `<button class="btn-conector" data-quitar-api="${c.id}">Quitar API</button>` : ""}
      ${c.desconectado
        ? `<button class="btn-conector" data-reconectar="${c.id}">Reconectar</button>`
        : `<button class="btn-conector peligro" data-desconectar="${c.id}">Desconectar</button>`}
    </span></div>`;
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

function cambiarVista(nombre) {
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("activo", b.dataset.vista === nombre));
  for (const v of ["oficina", "aprobaciones", "cola", "analiticas", "conectores"]) {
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

cargar();
