# Sitio web — Worker `solvatek-cl`

Última actualización: 2026-12-04. Fuente principal: código DESPLEGADO del
Worker `solvatek-cl` (versión `66141689`, desplegada el 2026-12-04 06:28 UTC),
leído por la API de Cloudflare el 2026-12-04. El código fuente de esa versión
NO está en este PC (ver más abajo).

## Arquitectura

- Worker único `solvatek-cl`, cuenta personal de Carlos, dominios
  `solvatek.cl` y `www.solvatek.cl` (dominio propio).
- HTML estático embebido en el Worker como módulos de texto:
  `code.html` (español) y `code.en.html` (inglés), más `styles.css`
  (Tailwind compilado), `sitemap.xml`, `robots.txt`, `favicon.svg`,
  `apple-touch-icon.png`, `og-image.png` y `assets/conexiones-api.jpg`.
- Rutas: `/` y `/index.html` (ES), `/en` y `/en/` (EN), `/sv` y `/sv/`
  (redirección 301 a `/`), `/api/contact` (POST), y los archivos estáticos.
- Secretos del Worker (solo nombres, verificados el 2026-12-04):
  `BREVO_API_KEY` y `AGENTES_WEBHOOK_SECRET`.

## Formulario de contacto (`POST /api/contact`)

1. Campos: Nombre, Empresa, Email, Teléfono, Mensaje, más el campo trampa
   `website` (honeypot, oculto).
2. Rate limit: 5 envíos cada 10 minutos por IP (en memoria del Worker).
3. Validación en servidor: nombre, correo válido, teléfono y mensaje
   obligatorios; si falla devuelve 400.
4. Copia al Worker de agentes: si existe `AGENTES_WEBHOOK_SECRET`, envía en
   segundo plano `POST https://solvatek-social-agents.cferrerbickell.workers.dev/api/web/contacto`
   con la cabecera `x-webhook-secret` y el cuerpo {nombre, empresa, correo,
   telefono, mensaje, pais}. Un fallo de esa copia no afecta el correo.
5. Envío del correo por la API de Brevo (`/v3/smtp/email`) como siempre.
   Remitente «Solvatek Web» (correo personal de Carlos como remitente).

El Worker de agentes valida esa cabecera contra su secreto
`WEBHOOK_WEB_SECRET` (mismo valor compartido entre ambos Workers; verificado
que el nombre de cabecera coincide el 2026-12-04). Regla C.4: no romper el
flujo de Brevo.

## Beacon de visitas

Al final de ambas versiones del HTML hay un script que envía con
`navigator.sendBeacon` la URL visitada y el referrer a
`https://solvatek-social-agents.cferrerbickell.workers.dev/api/web/visita`.
No envía datos personales. El Worker de agentes guarda solo las visitas
desde Chile (país de Cloudflare) y clasifica el origen (Instagram, Facebook,
Google orgánico, anuncio de Meta, referido o directo) en la clave KV
`web:visitas`. Estado al 2026-12-04 23:05 UTC: la clave existe pero sin días
registrados (sin visitas contadas aún).

## Construcción y despliegue

- Versión inglesa: se genera con `build/make_en.py` (regla A.3). El script
  no está en este PC: «no registrado» cómo se ejecuta.
- Despliegue: `wrangler deploy` en la cuenta personal de Carlos, solo a
  pedido expreso (regla C.1).
- Historial de despliegues (API de Cloudflare): 2026-10-12 (subida), 2026-12-04
  06:28 UTC (cambio de secreto + despliegue `66141689`, vigente).

## Copias del código del sitio

| Lugar | Qué tiene | Estado |
|---|---|---|
| `C:\Users\cferr\Desktop\solvatek` | Versión del 2026-09-29: `code.html`, `code.sv.html`, `src/index.js` (161 líneas), `DESIGN.md`, `wrangler.toml` | DESACTUALIZADA: sin `/en`, sin honeypot ni rate limit, sin copia al Worker de agentes, sin beacon. No es repo git. |
| Worker `solvatek-cl` desplegado | Versión vigente con todo lo descrito arriba | Es la única copia completa conocida. |
| Repo GitHub del sitio | no registrado | No se encontró en este PC. |

Existe además un Worker antiguo `solvatek-website` (última modificación
2026-07-10), sin uso conocido: «no registrado» si sirve tráfico.
