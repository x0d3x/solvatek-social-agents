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
