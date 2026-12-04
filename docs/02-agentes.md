# Agentes

Cada agente tiene especificación propia en `agents/`. Resumen de límites:

- **Orquestador**: planifica y reparte; no produce contenido ni publica.
- **Diseñador**: genera piezas sin texto quemado cuando el texto es crítico;
  el texto final se compone en plantilla (ver `docs/06-generacion-de-imagenes.md`).
- **Redactor**: copys en español, tuteo, máx. 5 hashtags, primer renglón = gancho.
- **SEO**: keywords por servicio + alcance nacional (Chile) e internacional, bio y títulos.
- **Publicador**: solo API oficial de Meta; respeta cola, horario y anti-duplicados.
- **Crecimiento**: SEMIAUTOMÁTICO. La API oficial no permite seguir personas;
  prepara listas e interacciones, la persona confirma en tandas cortas.
  Sin dejar de seguir sistemático: prohibido para este agente (decisión
  de Carlos, 2026-12-03); la lista de seguidos es cartera de prospectos.
- **Métricas**: reporta por «cuentas alcanzadas» y multiplicador sobre la mediana,
  no por vistas crudas.
- **Publicidad**: crea campañas SOLO en pausa; activar o subir presupuesto
  requiere aprobación humana expresa.

## Agentes de crecimiento (agregados 2026-12-03, elección de Carlos)

- **Crecimiento** (redefinido 2026-12-03): recolecta posibles clientes en
  Google Maps (Places API), buscadores web y perfiles públicos de Instagram
  y Facebook. No juzga ni contacta: entrega la lista al Prospector.
- **Prospector** (redefinido 2026-12-03): analiza lo recolectado y decide si
  es viable — sin web, o con web caída, desactualizada, con errores o que no
  se ve bien en celular —, con puntaje, evidencia y pitch listo. El envío se
  confirma en tandas.
- **Atención (Inbox)**: ninguna consulta sin respuesta; lo caliente va
  derivado al WhatsApp de Solvatek con resumen.
- **Guardián**: QA obligatorio antes de Aprobaciones — ortografía, datos
  duros, marca y la regla de no mostrar contenido de IA.

En la oficina virtual estos agentes se agrupan en la zona **Ventas**,
junto a Crecimiento.
- **Analista de Ads**: costo–beneficio de Meta Ads (CPL, CPA, ROAS, punto de
  equilibrio y semáforo escalar/mantener/pausar por campaña). Juzga las
  campañas que crea Publicidad; no gasta, recomienda con números.
