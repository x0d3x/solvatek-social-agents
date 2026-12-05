# Archivos del proyecto

Última actualización: 2026-12-04. Construido desde el disco, `git log` y la
API de Cloudflare, no de memoria.

## ADVERTENCIA: copias del código de agentes

| Copia | Dónde | Estado al 2026-12-04 23:05 UTC |
|---|---|---|
| Repo `x0d3x/solvatek-social-agents`, rama `main` | GitHub (fuente durable) | **Manda.** Commit `b9753e7` (PR #23) = versión desplegada `6a61a5b0` (2026-12-05 03:00 UTC); antes `68db83e` = `7b2db732`. |
| Checkout local del repo | Carpeta de trabajo de la sesión en este PC (temporal: se borra con la sesión) | Igual a `main`. Usar GitHub como fuente. |
| Versión `4f9501e8` («repo principal» de la regla C.2) | Solo existía dentro del bundle desplegado; se extrajo a una carpeta temporal para la fusión | Reemplazada en producción a las 22:40 UTC; su funcionalidad está fusionada en `main` salvo lo listado en `07-pendientes.md`. |

Antes de desplegar: confirmar con Carlos qué código manda (regla C.2).

## Repo `x0d3x/solvatek-social-agents`

| Ruta | Qué es |
|---|---|
| `README.md` | Presentación del sistema y tabla de agentes |
| `agents/*.md` | Una ficha por agente (17 fichas) |
| `config/marca-solvatek.json` | Marca, contactos, paleta, ids de Meta, alcance |
| `docs/01-arquitectura.md` | Arquitectura; incluye la sección de la fusión del 2026-12-04 |
| `docs/02-agentes.md` | Resumen de límites por agente |
| `docs/03-panel-oficina.md` | Panel y oficina isométrica |
| `docs/04-conectores-y-apis.md` | Conectores y límites de las APIs |
| `docs/05-roadmap.md` | Hoja de ruta |
| `docs/06-generacion-de-imagenes.md` | Generación de imágenes |
| `docs/agentes-detalle.md` | Los 20 agentes en detalle |
| `contexto/*.md` | Estos documentos de contexto |
| `panel/index.html`, `panel/app.js`, `panel/styles.css`, `panel/oficina-iso.js`, `panel/assets/` | Panel web (se sirve como assets del Worker) |
| `worker/wrangler.toml` | Configuración del Worker: D1, KV, AI, crons, `URL_PUBLICA` |
| `worker/schema.sql` | Esquema de D1 (con la columna `extra`) |
| `worker/src/index.js` | Rutas, login, cron, publicación, prospección, comentarios, métricas, `/media`, `/api/web/*` |
| `worker/src/cola.js` | Agentes, 15 temas, plan semanal, avance de la cola, aprobaciones, conectores |
| `worker/src/almacen.js` | Persistencia en D1 (y en memoria para pruebas) |
| `worker/src/config.js` | Configuración recomendada y límites del panel |
| `worker/src/errores.js` | Registro de errores (D1) con tachado de secretos |
| `worker/src/publicacion.js` | Veredicto y publicación en Meta, intervalos |
| `worker/src/prospector.js` | Google Places, oferta, CRM, lista para seguir |
| `worker/src/metricas.js` | Historial, ranking, seguidores, radar, informe |
| `worker/src/interaccion.js` | Respuestas a comentarios |
| `worker/src/web.js` | Visitas y formulario del sitio |
| `worker/test/*.test.js` | 71 pruebas (`node --test test/*.test.js` desde `worker/`) |
| `worker/servidor-local.js` | Servidor local del panel en el puerto 8787 |
| `worker/deploy.py`, `worker/cargar-secreto.py`, `worker/cargar-secreto-gemini.py` | Scripts de despliegue y carga de secretos (uso solo a pedido) |

Historial: 55 commits entre 2026-12-03 y 2026-12-04, PR #1 a #17 (ver
`git log`).

## Sitio web

| Ruta | Qué es | Estado |
|---|---|---|
| `C:\Users\cferr\Desktop\solvatek\` | Copia antigua del sitio (2026-09-29): `code.html`, `code.sv.html`, `src/index.js`, `DESIGN.md`, `wrangler.toml`, `package.json`, iconos, `robots.txt`, `sitemap.xml` | DESACTUALIZADA; no es repo git |
| Worker `solvatek-cl` desplegado | `code.html`, `code.en.html`, `styles.css`, `index.js` y estáticos | Única copia completa conocida |
| `build/make_en.py` | Generador de la versión inglesa | NO está en este PC |
| Repo del sitio en GitHub | — | no registrado |
