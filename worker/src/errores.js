// Registro de errores para la pestaña Errores del panel.
// En línea vive en D1 (tabla `errores`, se crea sola la primera vez); sin
// D1 (servidor local, tests) en memoria. Se guardan los últimos MAX_ERRORES
// y nunca se guarda una clave o token: se tachan antes de escribir.

const MAX_ERRORES = 500;
const ORIGENES = new Set(["servidor", "cron", "verificacion", "panel", "cola", "gemini", "disenador", "publicador", "prospector", "interaccion", "metricas", "web", "archivo", "vigia"]);

import { registrarLog } from "./log.js";

// Tacha lo que parezca credencial: parámetros de URL tipo access_token/key,
// cabeceras Bearer y cadenas largas sin espacios (tokens de Meta, claves AIza…).
export function tacharSecretos(texto) {
  return String(texto ?? "")
    .replace(/((?:access_token|token|ticket|key|clave|api_key|apikey|secret)=)[^&\s"']+/gi, "$1[oculto]")
    .replace(/(Bearer\s+)[^\s"']+/gi, "$1[oculto]")
    .replace(/\b(?:EAA|AIza|ya29\.|sk-)[A-Za-z0-9._-]{8,}/g, "[oculto]")
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, "[oculto]");
}

function limpiar({ origen, mensaje, detalle, ruta }) {
  return {
    origen: ORIGENES.has(origen) ? origen : "servidor",
    mensaje: tacharSecretos(mensaje).slice(0, 300) || "error sin mensaje",
    detalle: tacharSecretos(detalle).slice(0, 4000) || null,
    ruta: ruta ? tacharSecretos(ruta).slice(0, 200) : null,
  };
}

const memoria = [];
let tablaLista = false;

async function asegurarTabla(db) {
  if (tablaLista) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS errores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fecha TEXT DEFAULT (datetime('now')),
    origen TEXT NOT NULL,
    mensaje TEXT NOT NULL,
    detalle TEXT,
    ruta TEXT
  )`).run();
  tablaLista = true;
}

// Registrar un error nunca debe romper la petición que lo causó.
export async function registrarError(env, datos) {
  const e = limpiar(datos);
  try {
    if (env && env.DB) {
      await asegurarTabla(env.DB);
      await env.DB.batch([
        env.DB.prepare("INSERT INTO errores (origen, mensaje, detalle, ruta) VALUES (?, ?, ?, ?)").bind(e.origen, e.mensaje, e.detalle, e.ruta),
        env.DB.prepare(`DELETE FROM errores WHERE id <= (SELECT id FROM errores ORDER BY id DESC LIMIT 1 OFFSET ${MAX_ERRORES})`),
      ]);
    } else {
      memoria.unshift({ id: (memoria[0]?.id || 0) + 1, fecha: new Date().toISOString(), ...e });
      memoria.length = Math.min(memoria.length, MAX_ERRORES);
    }
  } catch (err) {
    console.error("No se pudo registrar el error:", e.mensaje, String(err && err.message));
  }
  // Todo error queda también en el Log completo.
  await registrarLog(env, { tipo: "error", origen: e.origen, accion: e.mensaje, detalle: [e.detalle, e.ruta].filter(Boolean).join(" · ") || null });
}

export async function listarErrores(env, limite = 200) {
  if (env && env.DB) {
    await asegurarTabla(env.DB);
    const { results } = await env.DB.prepare("SELECT * FROM errores ORDER BY id DESC LIMIT ?").bind(limite).all();
    return results;
  }
  return memoria.slice(0, limite);
}

export async function borrarErrores(env) {
  if (env && env.DB) {
    await asegurarTabla(env.DB);
    await env.DB.prepare("DELETE FROM errores").run();
  } else memoria.length = 0;
}

// Solo para tests.
export function _vaciarErrores() {
  memoria.length = 0;
}
