-- Esquema D1 para persistir el estado del panel (fase 2).
-- Hoy el Worker corre en memoria; estas tablas calzan 1:1 con la API.

CREATE TABLE IF NOT EXISTS trabajos (
  id TEXT PRIMARY KEY,
  semana TEXT NOT NULL,
  agente TEXT NOT NULL,
  tipo TEXT NOT NULL,
  tema TEXT,
  detalle TEXT,
  estado TEXT NOT NULL DEFAULT 'en_cola',
  hash TEXT NOT NULL,
  motivo_rechazo TEXT,
  creado_en TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_trabajos_estado ON trabajos(estado);
CREATE INDEX IF NOT EXISTS idx_trabajos_hash ON trabajos(hash);

CREATE TABLE IF NOT EXISTS publicaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trabajo_id TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE, -- anti-duplicados
  plataforma TEXT NOT NULL,   -- instagram | facebook
  url_publicada TEXT,
  publicada_en TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS aprobaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trabajo_id TEXT NOT NULL,
  decision TEXT NOT NULL,     -- aprobado | rechazado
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
