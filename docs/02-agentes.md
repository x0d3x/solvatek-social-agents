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
  requiere aprobación humana expresa. Trabaja en conjunto con el Diseñador
  (desde 2026-12-04, pedido de Carlos): cada semana le encarga una pieza de
  anuncio más llamativa que un post; el anuncio pasa por el Redactor (texto)
  y el Guardián (calidad y contexto) antes de llegar a Aprobaciones.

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
- **Tendencias**: vigila formatos, hashtags y temas del rubro en Chile y
  propone los temas de la semana (Contenido). Solo propone; adapta la idea,
  nunca copia la pieza ajena.
- **Carruseles**: diseña los posts en formato carrusel, de 4 a 7 láminas,
  con la identidad de marca (Diseño). Pasa por Redactor y Guardián.
- **Enriquecedor**: completa la ficha de cada prospecto que el Prospector
  marca como viable (WhatsApp, Instagram, correo, encargado) solo con datos
  públicos verificables; lo que no se verifica queda vacío (Ventas).
- **Interacción**: comenta y responde historias de las cuentas objetivo
  en tandas confirmadas, con textos únicos y dentro de los topes de
  Configuración (Ventas).
- **Reputación**: detecta reseñas de Google, redacta las respuestas como
  borrador en Aprobaciones y prepara pedidos de reseña a clientes reales;
  prohibido inventar reseñas (Datos).
