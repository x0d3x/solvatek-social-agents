# Worker — API y Orquestador

Cloudflare Worker `solvatek-social-agents` (cuenta personal de Carlos).

- `src/cola.js`: lógica pura (agentes, plan semanal, aprobaciones,
  anti-duplicados por hash, Analista de Ads).
- `src/almacen.js`: guarda la cola en D1 (binding `DB`) o en memoria si no
  hay D1 (servidor local y tests).
- `src/config.js`: tiempos e intervalos anti-baneo (posts por día/semana, horas entre posts, horario, tandas de interacción). Valores recomendados por defecto, topes duros y la regla `puedePublicar`. Se guarda en KV (`config`) desde la pestaña Configuración (`GET/POST /api/config`).
- Tests: `node --test test/cola.test.js test/almacen.test.js test/conectores.test.js test/tarea-semanal.test.js test/config.test.js`
- `src/index.js`: API `/api/estado`, `/api/trabajos`, `/api/aprobaciones`,
  `/api/aprobar`, `/api/rechazar`, `/api/ads/analizar`, `/api/ads/simular`,
  `/api/plan`; el resto lo sirve el panel (assets).
- `schema.sql`: tablas de la base D1 `solvatek-social-agents` (trabajos,
  publicaciones, aprobaciones, métricas de Ads). Ya aplicado en producción.
  Para `wrangler dev` local: `npx wrangler d1 execute solvatek-social-agents --local --file=schema.sql`
  (en Windows, desde una ruta corta: con rutas largas workerd falla).
- `servidor-local.js`: panel + API en local (http://127.0.0.1:8787).
- Deploy: `python3 deploy.py` (wrangler, token vía surrogante, sin imprimirlo).
- Cron: lunes 12:00 UTC (~09:00 Santiago) — `scheduled` crea el plan de la semana en D1 si falta; no hace nada con el sistema en pausa o en inicio fresco.

**En línea:** https://solvatek-social-agents.cferrerbickell.workers.dev
La cola, las aprobaciones y el registro anti-duplicados viven en D1 y
sobreviven a reinicios del Worker. «Publicado» todavía solo marca el estado:
la publicación real en Meta llega en la fase 2 del roadmap.
