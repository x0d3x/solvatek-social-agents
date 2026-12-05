-- Esquema D1 del panel: la cola de trabajos, el registro de publicaciones
-- (anti-duplicados) y el historial de aprobaciones viven aquí, no en memoria.
-- Aplicar: npx wrangler d1 execute solvatek-social-agents --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS trabajos (
  id TEXT PRIMARY KEY,
  semana TEXT NOT NULL,          -- lunes de la semana (YYYY-MM-DD, hora de Santiago)
  agente TEXT NOT NULL,
  tipo TEXT NOT NULL,
  tema TEXT,
  detalle TEXT,
  estado TEXT NOT NULL DEFAULT 'en_cola',
  hash TEXT NOT NULL,
  imagen TEXT,
  hashtags TEXT,                 -- JSON: ["DesarrolloWeb", ...]
  motivo_rechazo TEXT,
  orden INTEGER NOT NULL DEFAULT 0,
  extra TEXT,                    -- JSON: datos de la publicación real (link, espera, generaciones)
  creado_en TEXT DEFAULT (datetime('now')),
  actualizado_en TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_trabajos_semana ON trabajos(semana);
CREATE INDEX IF NOT EXISTS idx_trabajos_estado ON trabajos(estado);
CREATE INDEX IF NOT EXISTS idx_trabajos_hash ON trabajos(hash);

CREATE TABLE IF NOT EXISTS publicaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trabajo_id TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE,     -- anti-duplicados: el mismo contenido no sale dos veces
  plataforma TEXT NOT NULL,      -- instagram | facebook
  url_publicada TEXT,
  publicada_en TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS aprobaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trabajo_id TEXT NOT NULL,
  decision TEXT NOT NULL,        -- aprobado | rechazado
  motivo TEXT,
  fecha TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS metricas_ads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  semana TEXT NOT NULL,
  campana TEXT,
  gasto INTEGER NOT NULL DEFAULT 0,
  leads INTEGER NOT NULL DEFAULT 0,
  ventas INTEGER NOT NULL DEFAULT 0,
  ticket_promedio INTEGER NOT NULL DEFAULT 0,
  cpl REAL, cpa REAL, roas REAL, semaforo TEXT
);

-- Registro de la pestaña Errores (el Worker también la crea solo si falta).
-- Guarda los últimos 500; claves y tokens se tachan antes de escribir.
CREATE TABLE IF NOT EXISTS errores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha TEXT DEFAULT (datetime('now')),
  origen TEXT NOT NULL,          -- servidor | cron | verificacion | panel
  mensaje TEXT NOT NULL,
  detalle TEXT,
  ruta TEXT
);

-- Registro de la pestaña Log (el Worker también la crea solo si falta).
-- Guarda los últimos 5000; los campos con claves o tokens se ocultan.
CREATE TABLE IF NOT EXISTS registro_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha TEXT DEFAULT (datetime('now')),
  tipo TEXT NOT NULL,            -- cambio | error | publicacion | sistema | sesion
  origen TEXT,
  accion TEXT NOT NULL,
  detalle TEXT,
  estado INTEGER
);

-- Migración 2026-12-04 (bases creadas antes): ALTER TABLE trabajos ADD COLUMN extra TEXT;
