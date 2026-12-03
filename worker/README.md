# Worker — API y Orquestador

Cloudflare Worker `solvatek-social-agents` (cuenta personal de Carlos).

- `src/cola.js`: lógica pura (agentes, plan semanal, aprobaciones,
  anti-duplicados por hash, Analista de Ads). Testeada: `node --test test/`
- `src/index.js`: API `/api/estado`, `/api/trabajos`, `/api/aprobaciones`,
  `/api/aprobar`, `/api/rechazar`, `/api/ads/analizar`, `/api/ads/simular`,
  `/api/plan`; el resto lo sirve el panel (assets).
- `schema.sql`: tablas D1 listas para persistir el estado (fase 2).
- `servidor-local.js`: panel + API en local (http://127.0.0.1:8787).
- Deploy: `python3 deploy.py` (wrangler, token vía surrogante, sin imprimirlo).
- Cron: lunes 12:00 UTC (~09:00 Santiago) — regenera el plan semanal.

**En línea:** https://solvatek-social-agents.cferrerbickell.workers.dev
Estado actual en memoria: aprobar publica en la sesión del Worker; la
persistencia real llega con D1 + la API de Meta (fases 2–3 del roadmap).
