// Log completo del sistema para la pestaña Log del panel: cada
// modificación hecha desde el panel, cada error, cada publicación y cada
// ronda programada. En línea vive en D1 (tabla `registro_log`, se crea sola
// la primera vez); sin D1 (servidor local, tests) en memoria. Se guardan los
// últimos MAX_LOG registros y nunca se guarda una clave o token.
import { tacharSecretos } from "./errores.js";

export const MAX_LOG = 5000;
export const TIPOS_LOG = ["cambio", "error", "publicacion", "sistema", "sesion"];

// Campos que jamás se guardan, aunque vengan en el cuerpo de una petición.
const CAMPO_SECRETO = /clave|token|secret|password|contrasena/i;

export function ocultarCampos(valor) {
  if (Array.isArray(valor)) return valor.map(ocultarCampos);
  if (valor && typeof valor === "object") {
    const out = {};
    for (const [k, v] of Object.entries(valor)) out[k] = CAMPO_SECRETO.test(k) ? (v ? "[oculto]" : v) : ocultarCampos(v);
    return out;
  }
  return valor;
}

const memoria = [];
let tablaLista = false;

async function asegurarTabla(db) {
  if (tablaLista) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS registro_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fecha TEXT DEFAULT (datetime('now')),
    tipo TEXT NOT NULL,
    origen TEXT,
    accion TEXT NOT NULL,
    detalle TEXT,
    estado INTEGER
  )`).run();
  tablaLista = true;
}

function limpiar({ tipo, origen, accion, detalle, estado }) {
  const det = detalle === undefined || detalle === null ? null : typeof detalle === "string" ? detalle : JSON.stringify(ocultarCampos(detalle));
  return {
    tipo: TIPOS_LOG.includes(tipo) ? tipo : "sistema",
    origen: origen ? tacharSecretos(origen).slice(0, 80) : null,
    accion: tacharSecretos(accion).slice(0, 300) || "sin descripción",
    detalle: det === null ? null : tacharSecretos(det).slice(0, 4000),
    estado: Number.isInteger(estado) ? estado : null,
  };
}

// Escribir en el log nunca debe romper la petición que lo causó.
export async function registrarLog(env, datos) {
  const l = limpiar(datos);
  try {
    if (env && env.DB) {
      await asegurarTabla(env.DB);
      await env.DB.batch([
        env.DB.prepare("INSERT INTO registro_log (tipo, origen, accion, detalle, estado) VALUES (?, ?, ?, ?, ?)").bind(l.tipo, l.origen, l.accion, l.detalle, l.estado),
        env.DB.prepare(`DELETE FROM registro_log WHERE id <= (SELECT id FROM registro_log ORDER BY id DESC LIMIT 1 OFFSET ${MAX_LOG})`),
      ]);
    } else {
      memoria.unshift({ id: (memoria[0]?.id || 0) + 1, fecha: new Date().toISOString(), ...l });
      memoria.length = Math.min(memoria.length, MAX_LOG);
    }
  } catch (err) {
    console.error("No se pudo escribir el log:", l.accion, String(err && err.message));
  }
}

export async function listarLog(env, { limite = 300, tipo = null } = {}) {
  const n = Math.min(Math.max(1, Number(limite) || 300), 2000);
  const filtro = TIPOS_LOG.includes(tipo) ? tipo : null;
  if (env && env.DB) {
    await asegurarTabla(env.DB);
    const q = filtro
      ? env.DB.prepare("SELECT * FROM registro_log WHERE tipo = ? ORDER BY id DESC LIMIT ?").bind(filtro, n)
      : env.DB.prepare("SELECT * FROM registro_log ORDER BY id DESC LIMIT ?").bind(n);
    return (await q.all()).results;
  }
  return memoria.filter((x) => !filtro || x.tipo === filtro).slice(0, n);
}

// Todo el log, del más antiguo al más nuevo, para descargarlo antes de
// borrarlo. `hastaId`: el último registro incluido.
export async function exportarLog(env) {
  let registros;
  if (env && env.DB) {
    await asegurarTabla(env.DB);
    registros = (await env.DB.prepare("SELECT * FROM registro_log ORDER BY id ASC LIMIT ?").bind(MAX_LOG).all()).results;
  } else registros = [...memoria].reverse();
  return { registros, hastaId: registros.length ? registros[registros.length - 1].id : 0 };
}
// Borra solo lo que ya se descargó (id <= hastaId): lo que entró después
// de la descarga se conserva.
export async function borrarLog(env, hastaId) {
  const tope = Number(hastaId);
  if (!Number.isInteger(tope) || tope < 1) return 0;
  if (env && env.DB) {
    await asegurarTabla(env.DB);
    const r = await env.DB.prepare("DELETE FROM registro_log WHERE id <= ?").bind(tope).run();
    return (r.meta && r.meta.changes) || 0;
  }
  const antes = memoria.length;
  for (let i = memoria.length - 1; i >= 0; i--) if (memoria[i].id <= tope) memoria.splice(i, 1);
  return antes - memoria.length;
}

// Qué significa cada acción del panel, en palabras.
export const ACCIONES_PANEL = {
  "/api/login": "Inicio de sesión en el panel",
  "/api/logout": "Cierre de sesión",
  "/api/pausa": "Pausa o reanudación del sistema",
  "/api/reiniciar": "Reinicio de la cola (inicio fresco)",
  "/api/conector": "Conexión o desconexión de un conector",
  "/api/conector/clave": "API de un conector agregada o quitada",
  "/api/verificar": "Verificación de las APIs",
  "/api/aprobar": "Aprobación de un trabajo",
  "/api/rechazar": "Rechazo de un trabajo",
  "/api/trabajos/borrar": "Borrado de trabajos de la cola",
  "/api/errores/borrar": "Borrado del registro de errores",
  "/api/log/borrar": "Borrado del log (descargado antes en un zip)",
  "/api/gemini/probar-imagen": "Prueba de imagen con Gemini",
  "/api/agente/pausa": "Pausa o reanudación de un agente",
  "/api/agente/reiniciar": "Reinicio del trabajo de un agente",
  "/api/agente/prompt": "Prompt nuevo guardado para un agente",
  "/api/agente/prompt/usar": "Cambio del prompt en uso de un agente",
  "/api/agente/prompt/borrar": "Borrado de un prompt guardado de un agente",
  "/api/agente/prompt/editar": "Edición de un prompt guardado de un agente",
  "/api/vigia/revisar": "Revisión del Vigía pedida desde el panel",
  "/api/seguidores/agregar": "Cuentas agregadas a Prospectos (seguidores de la competencia)",
  "/api/seguidores/estado": "Cambio de estado de cuentas en Prospectos",
  "/api/seguidores/borrar": "Borrado de cuentas de Prospectos",
  "/api/agente/instrucciones": "Cambio de las instrucciones de un agente",
  "/api/config": "Cambio de la configuración",
  "/api/plan": "Cambio del plan",
  "/api/prospectar": "Búsqueda de clientes en Google Maps",
  "/api/prospecto/estado": "Cambio de estado de un prospecto (CRM)",
  "/api/ads/analizar": "Análisis de Ads",
  "/api/ads/simular": "Simulación de Ads",
  "/api/web/contacto": "Mensaje recibido del formulario de solvatek.cl",
  "/api/archivo/imagenes": "Archivo de imágenes en GitHub pedido desde el panel",
};

// Rutas que no se registran: ruido o ya quedan en Errores.
export const SIN_LOG = new Set(["/api/web/visita", "/api/errores"]);

// Solo para tests.
export function _vaciarLog() {
  memoria.length = 0;
  tablaLista = false;
}
