# Solvatek Social Agents

Sistema agéntico para las redes sociales de trabajo de **Solvatek**, inspirado en la
arquitectura del proyecto `viral-clip-agent` de Sebastián (panel + Worker + cola de
trabajos + «Cerebro» programado), adaptado a contenido de marca.

> **Piloto:** Solvatek — Instagram `@solvatek.cl` y Página de Facebook `Solvatek.cl`
> **Alcance actual (fase 1):** solo publicaciones de **imágenes** (posts y carruseles).
> Sin video, sin reels, sin narrador por el momento.

## Los agentes

| Agente | Responsabilidad |
|---|---|
| Orquestador | Planifica la semana, reparte tareas y pide aprobación humana |
| Diseñador | Genera las piezas gráficas con la identidad de marca |
| Redactor | Copys, títulos y hashtags de cada publicación |
| SEO | Palabras clave, descubribilidad y optimización de perfil |
| Publicador | Cola y calendario; publica vía API oficial de Meta |
| Crecimiento | Recolecta posibles clientes en Google Maps, la web, Instagram y Facebook |
| Métricas | Lee insights, rankea resultados y alimenta el plan siguiente |
| Publicidad | Propone campañas de Meta Ads y las deja creadas en pausa |
| Prospector | Analiza lo recolectado: viable si no tiene web o la tiene caída, desactualizada o con errores |
| Atención | Clasifica consultas y DMs, redacta respuestas y deriva a WhatsApp |
| Guardián | QA final: ortografía, datos, marca y que no se note contenido de IA |
| Analista de Ads | Costo–beneficio de Meta Ads: CPL, CPA, ROAS y semáforo por campaña |
| Tendencias | Detecta tendencias y temas del rubro en Chile y propone los de la semana |
| Carruseles | Diseña carruseles educativos lámina por lámina con la identidad de marca |
| Enriquecedor | Completa la ficha de contacto de cada prospecto viable con datos públicos |
| Licitaciones | Busca licitaciones de software en Mercado Público y avisa con fecha de cierre |
| Interacción | Calienta cuentas objetivo con comentarios y respuestas en tandas confirmadas |
| Reputación | Gestiona reseñas de Google y prepara pedidos de reseña a clientes reales |

**Regla de oro:** ningún agente publica ni gasta dinero sin aprobación humana
explícita registrada en el panel.

## El panel

- **Oficina virtual**: cada agente visible como personaje en su escritorio,
  con su estado real (trabajando, esperando aprobación, bloqueado, listo).
- **Calendario y cola** de publicaciones con anti-duplicados.
- **Aprobaciones**: borradores de imagen + copy listos para OK / rechazo.
- **Analíticas**: alcance, seguidores, mejores posts, gasto en Ads.
- **Conectores**: estado de salud de cada API (conectado / por vencer / caído).

## Conectores (solo APIs oficiales)

Meta Graph API (Instagram + Facebook) · Meta Marketing API (Ads) ·
Gmail API · Google Calendar API · **Gemini API** (texto e imagen) ·
Ideogram API (imágenes con texto) — ver `docs/04-conectores-y-apis.md`.

Lo que la API oficial no permite (seguir/dejar de seguir automáticamente)
queda **semiautomático**: el agente prepara, la persona confirma en tandas.

## Estructura

```
agents/    Especificación de cada agente (rol, entradas, salidas, límites)
config/    Marca piloto y parámetros (sin secretos)
docs/      Arquitectura, panel, conectores, imágenes y roadmap
panel/     Panel interactivo + oficina virtual (por construir)
worker/    Orquestador, cola y publicador (por construir)
```

## Roadmap

1. **Fase 1** — Panel + Orquestador + Diseñador/Redactor/SEO en modo borrador.
2. **Fase 2** — Publicador oficial con aprobación y anti-duplicados.
3. **Fase 3** — Métricas, Crecimiento semiautomático y Publicidad en pausa.

Detalle en `docs/05-roadmap.md`.
