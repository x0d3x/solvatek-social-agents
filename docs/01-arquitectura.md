# Arquitectura

Patrón tomado de `viral-clip-agent` (Sebastián), cambiando clips por publicaciones:

```
Cron / horario ──> ORQUESTADOR («Cerebro»)
                      │ crea trabajos en la COLA (D1)
        ┌─────────────┼──────────────┬───────────────┐
     Diseñador     Redactor/SEO   Crecimiento     Métricas
        └─────────────┴──────┬─────┴───────────────┘
                             ▼
                    BORRADOR en el PANEL
                             ▼
                  APROBACIÓN HUMANA (obligatoria)
                             ▼
              PUBLICADOR ──> Meta Graph API ──> IG / FB
                             ▼
              Registro anti-duplicados + link publicado
                             ▼
              MÉTRICAS ──> informe ──> plan de la semana siguiente
```

- **Panel** (web): oficina virtual, cola, aprobaciones, analíticas, conectores.
- **Worker** (Cloudflare): orquestador, cola, publicador, salud de conectores.
- **Datos**: D1 (trabajos, publicaciones, aprobaciones), R2 (imágenes finales).
- **Eventos**: cada cambio de estado de un trabajo alimenta la oficina virtual;
  la animación de un agente es su estado real, no decoración.
- **Multi-marca a futuro**: la configuración vive en `config/` por marca
  (tenant), igual que el «Cerebro» por usuario en el proyecto de Sebastián.

## Publicación real, captación y métricas (2026-12-04)

Se sumaron los módulos que corrían en la versión desplegada aparte, sin perder
la oficina, Errores, Configuración ni las APIs pegadas en Conectores:

| Módulo | Qué hace |
|---|---|
| `src/publicacion.js` | Veredicto de calidad y publicación en Instagram y Facebook (Graph API). Ventana 09:00–21:00 Santiago, máximo 2 posts al día, 4 h entre posts, pausa de 24 h si Meta devuelve límite. |
| `src/prospector.js` | Búsqueda de negocios en Google Maps (Places), oferta para cada uno y estados de CRM. |
| `src/metricas.js` | Historial de publicaciones reales, alcance e interacciones, temas que mejor rinden, radar de competencia e informe semanal. |
| `src/interaccion.js` | Respuestas a comentarios de Instagram con textos fijos revisados (máximo 30 al día). |
| `src/web.js` | Visitas y formulario de contacto de solvatek.cl. |

Reglas que se mantienen:

- **Un post sale solo si lo aprobaste**: al aprobarlo queda «aprobado» y el
  Publicador lo publica (al momento o en la ronda de cada 30 minutos).
- Todos los tokens salen de Conectores (KV): Instagram/Facebook, Google Maps
  y Gemini. Los únicos secretos del Worker son `USUARIO_PANEL`,
  `CLAVE_PANEL` y, si el sitio lo usa, `WEBHOOK_WEB_SECRET`.
- Las imágenes generadas se sirven públicas en `/media/<id>` (Meta las
  descarga) y se borran al publicar o a los 30 días.
- Generador de imágenes: Gemini (API en Conectores) es el motor principal;
  si falla o no hay API, FLUX.1 schnell de Cloudflare (binding `AI`) de respaldo.

Tareas programadas (`wrangler.toml`):

- `*/30 * * * *`: piezas pendientes, publicación de lo aprobado, comentarios
  y medición.
- `0 12 * * 1` (lunes): plan con los temas que mejor rinden primero, búsqueda
  de clientes, seguidores, radar e informe semanal.

Datos en KV: `prospectos`, `metricas:historial`, `metricas:seguidores`,
`informe`, `radar`, `web:visitas`, `contactos_web`, `pub:registro`,
`comentarios:registro`, `comentarios:respondidos`, `imagen:<id>`.

Migración de D1 antes de desplegar: `ALTER TABLE trabajos ADD COLUMN extra TEXT;`
