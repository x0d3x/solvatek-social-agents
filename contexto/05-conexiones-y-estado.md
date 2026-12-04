# Conexiones y estado — sin valores de credenciales

Última actualización: 2026-12-04. Ningún valor de credencial se escribe aquí
(regla D). Estado verificado por la API de Cloudflare el 2026-12-04 salvo
donde se indique.

| Conexión | Qué es | Dónde vive | Estado | Verificado |
|---|---|---|---|---|
| Meta — app | App «Solvatek Social Agents» (id 1434569382080487) | Meta for Developers | Existe | `config/marca-solvatek.json` |
| Meta — Página e Instagram | Un solo token de Página sirve para Facebook e Instagram | KV `CONTROL`: `clave:instagram` y `clave:facebook` (también existe el secreto `META_PAGE_TOKEN`, ver nota) | Publica (2 posts reales el 2026-12-04). Caducidad «nunca»; acceso a datos por renovar hacia marzo de 2027. Sin permiso para responder comentarios («Missing Permission») | 2026-12-04 (KV y registros) |
| Meta Ads | Token de la API de marketing | KV `clave:meta-ads` | Guardado; por revalidar en ~60 días desde 2026-12-04 (hacia 2027-02-02). Sin prueba real contra la API de anuncios | 2026-12-04 (existe la clave) |
| Cuenta publicitaria personal | Cuenta de anuncios de Carlos | Meta | no registrado | sin verificar |
| Cuenta publicitaria «Solvatek.cl» | Dentro del portafolio, CLP, hora de Santiago, activa | Meta | SIN método de pago (lo agrega Carlos cuando decida publicar ads) | sin verificar en esta sesión |
| Google Maps / Places | API de Places (New) | KV `clave:google-maps` | Guardada | 2026-12-04 (existe la clave) |
| Gemini | API de Google para imágenes y textos (respaldo) | KV `clave:gemini` (también existe el secreto `GEMINI_API_KEY`, ver nota) | Cuota gratuita de imágenes = 0 (429 sin facturación); facturación sin confirmar | 2026-12-04 (existe la clave) |
| Generador de Cloudflare | FLUX.1 schnell, binding `AI` | Worker | Configurado en `7b2db732` | generación real sin verificar |
| Brevo | Envío del correo del formulario | Secreto `BREVO_API_KEY` del Worker `solvatek-cl` | Existe | 2026-12-04 (nombre del secreto) |
| Webhook sitio → agentes | Secreto compartido | `AGENTES_WEBHOOK_SECRET` (sitio) y `WEBHOOK_WEB_SECRET` (agentes) | Ambos existen; la cabecera `x-webhook-secret` coincide | 2026-12-04 |
| Login del panel | Usuario y clave | Secretos `USUARIO_PANEL` y `CLAVE_PANEL` del Worker de agentes | Existen; la clave es débil y sigue sin cambiarse | 2026-12-04 |
| Gmail | Avisos por correo | — | Sin credenciales (por conectar) | código |
| Google Calendar | — | — | EXCLUIDO por decisión de Carlos (regla B.10); quedó una credencial a medias fuera del sistema | — |
| KV `CONTROL` | Control del panel, claves de conectores y datos de crecimiento | id 3e06c33b185e4b04889d7d24a61b1039 | Activo | 2026-12-04 |
| D1 | Cola, aprobaciones, publicaciones, errores | base `solvatek-social-agents` | Activa, con la columna `extra` (2026-12-04) | 2026-12-04 |

Nota sobre secretos duplicados: el Worker de agentes tiene los secretos
`GEMINI_API_KEY` y `META_PAGE_TOKEN`, que agregó la versión `4f9501e8`. La
versión `7b2db732` NO los usa: lee los tokens de Conectores (KV). No se han
borrado; decidir con Carlos (ver `07-pendientes.md`).

## Secretos por Worker (solo nombres, 2026-12-04)

- `solvatek-cl`: `BREVO_API_KEY`, `AGENTES_WEBHOOK_SECRET`.
- `solvatek-social-agents`: `USUARIO_PANEL`, `CLAVE_PANEL`,
  `WEBHOOK_WEB_SECRET`, `GEMINI_API_KEY`, `META_PAGE_TOKEN`.

## Otros Workers de la cuenta (no tocar sin orden)

autumn-dream-c37d, casorio-cami, pan-pedidos, pedidos-pan, sigmarealty,
solvatek-website (antiguo), swarmfall, swarmfall-v2, wauuf-web,
wild-glade-6c9d. Cuáles pertenecen a «Clips Ultravirales»: no registrado;
regla C.3: esos no se tocan jamás.
