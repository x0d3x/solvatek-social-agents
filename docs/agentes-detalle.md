# Los 18 agentes, en detalle

Ficha de trabajo para perfeccionar cada agente. Por cada uno: qué hace, qué
reglas cumple, qué trabajo recibe cada semana, qué APIs usa, **qué funciona
hoy de verdad** y qué le falta. La fuente de verdad del texto que ve el panel
es `worker/src/cola.js` (`AGENTES` y `APIS_AGENTE`).

## Herramientas del panel para perfeccionarlos

- **Limpiar y empezar de nuevo** (detalle de cada agente): rehace sus
  trabajos de la semana desde el plan, sin rechazos ni bloqueos. No toca lo
  publicado ni las piezas de un post ya publicado; si rehace una pieza, su
  post vuelve a esperar tu aprobación.
- **Probar imagen con Gemini** (Diseñador, Carruseles y la tarjeta de Gemini
  en Conectores): genera una imagen 4:5 de prueba con la descripción que
  escribas; no se guarda ni se publica. Máximo una por minuto (tiene costo).
- **Instrucciones** (Diseñador): se suman a la descripción de la prueba.

## Cómo trabajan juntos

1. **Lunes 09:00** el Orquestador crea el plan de la semana (o al reanudar
   tras un inicio fresco).
2. **Cadena de cada post** (3 posts por semana, uno por servicio):
   Diseñador → Redactor → SEO → Guardián → *tus aprobaciones* → Publicador.
   El post se habilita cuando apruebas sus 4 piezas.
3. **Cadena de prospección**: Crecimiento recolecta → Prospector decide si es
   viable → Enriquecedor completa la ficha → (Interacción calienta la cuenta)
   → tú apruebas el contacto.
4. **Datos**: Métricas y Analista de Ads informan; Publicidad propone
   campañas en pausa.
5. **Regla de oro**: nadie publica, contacta ni gasta sin tu aprobación.

Estado de los trabajos: *en cola* → *trabajando* → *esperando aprobación* →
*aprobado / publicado* o *rechazado*. Si falta una fuente de datos queda
*bloqueado* con el motivo.

---

## Central

### 1. Orquestador
- **Rol**: planifica la semana, reparte tareas y pide aprobación.
- **Qué hace**: arma el plan semanal, crea los trabajos en la cola, los
  reparte y junta los borradores para tus Aprobaciones. No produce contenido
  ni publica.
- **Reglas**: 3 posts por semana (uno por servicio: web, sistemas de gestión,
  posicionamiento) + tareas semanales de Crecimiento, Prospector, Métricas y
  Analista de Ads. Con el sistema en pausa o en inicio fresco no crea nada.
  Si borras toda la cola, no la vuelve a crear sola esa semana.
- **Trabajo semanal**: crea 19 trabajos (15 de posts + 4 de datos/ventas).
- **APIs**: Gmail (avisos y resumen), Google Calendar (calendario).
- **Hoy funciona**: crear el plan (cron del lunes y al reanudar), avanzar la
  cola y mandar lo terminado a Aprobaciones.
- **Falta**: elegir los temas según lo que informen Métricas y Tendencias
  (hoy rota 3 temas fijos); enviar el resumen por Gmail; agendar en Calendar.

## Diseño

### 2. Diseñador
- **Rol**: piezas de imagen con la identidad de marca.
- **Qué hace**: una pieza por tema, en la plantilla de marca (negro, naranjo,
  blanco), 1080×1350 o 1080×1080, con titular, logo y pie con WhatsApp y web.
- **Reglas**: solo imágenes (sin video ni narrador); la pieza no dice ni
  muestra que es contenido generado; acepta tus **instrucciones** escritas en
  su detalle (máx. 1500 caracteres).
- **Trabajo semanal**: 3 «pieza de imagen», una por post.
- **APIs**: Gemini (generar y editar piezas con referencias de marca).
- **Hoy funciona**: usa 3 piezas ya hechas (`panel/assets/post-*.png`), una
  por tema. Al publicarse un post, las imágenes *generadas* se borran de la
  base; las plantillas fijas se conservan.
- **Falta**: pegar la API de Gemini y conectar la generación para crear
  piezas nuevas cada semana aplicando tus instrucciones.

### 3. Carruseles
- **Rol**: carruseles educativos lámina por lámina.
- **Qué hace**: historias de 4 a 7 láminas (gancho, desarrollo, cierre con
  WhatsApp) en la misma identidad que el Diseñador.
- **Reglas**: 1080×1350; el texto de cada lámina pasa por Redactor y Guardián;
  una idea por carrusel.
- **Trabajo semanal**: ninguno todavía.
- **APIs**: Gemini (láminas del carrusel).
- **Hoy funciona**: aparece en la oficina y su ficha; no produce nada.
- **Falta**: un tipo de trabajo «carrusel» en el plan, su paso en la cadena
  de aprobación y conectar la generación con Gemini.

## Contenido

### 4. Redactor
- **Rol**: copys, títulos y hashtags.
- **Qué hace**: texto en español con tuteo; gancho en el primer renglón,
  beneficio concreto y llamado a WhatsApp.
- **Reglas**: máximo 5 hashtags; no repetir textos entre posts.
- **Trabajo semanal**: 3 «texto del post».
- **APIs**: Gemini (redactar copys, títulos y hashtags).
- **Hoy funciona**: entrega el copy y los hashtags ya escritos de cada tema
  fijo.
- **Falta**: redactar copys nuevos por semana (hoy son textos fijos).

### 5. SEO
- **Rol**: keywords y descubribilidad.
- **Qué hace**: keyword objetivo por servicio con alcance Chile y extranjero;
  optimiza bio, nombre y títulos del perfil.
- **Reglas**: revisa cada borrador contra su keyword antes de aprobación.
- **Trabajo semanal**: 3 «keyword SEO».
- **APIs**: ninguna.
- **Hoy funciona**: entrega la keyword fija de cada tema.
- **Falta**: elegir keywords con datos de búsqueda reales y revisar el copy
  contra ella.

### 6. Tendencias
- **Rol**: tendencias y temas del rubro.
- **Qué hace**: vigila formatos, hashtags, temas y preguntas de pymes en
  Instagram, TikTok y Google; propone ideas.
- **Reglas**: solo propone; adapta la idea, nunca copia la pieza ajena.
- **Trabajo semanal**: ninguno todavía.
- **APIs**: ninguna (no hay API conectada para búsqueda pública).
- **Hoy funciona**: solo su ficha.
- **Falta**: una fuente de tendencias y un trabajo semanal cuyo resultado use
  el Orquestador para elegir temas.

## Publicación

### 7. Publicador
- **Rol**: cola y publicación vía la API oficial de Meta.
- **Qué hace**: publica en Instagram @solvatek.cl (y la Página de Facebook)
  solo lo que apruebas, en horario y con registro.
- **Reglas** (Configuración): máx. 2 posts al día y 7 a la semana, mínimo 4 h
  entre posts, entre 09:00 y 21:00, domingo libre, desfase de ±15 min,
  anti-duplicados por hash.
- **Trabajo semanal**: 3 «publicación».
- **APIs**: Instagram y Facebook (publicar), Google Calendar (agendar).
- **Hoy funciona**: el control de aprobación, anti-duplicados y las reglas de
  horario; aprobar el post lo marca «publicado» y lo registra.
- **Falta**: la publicación real en Meta (requiere pegar el token de la
  Página en Conectores e implementar el envío).

## Ventas

### 8. Crecimiento
- **Rol**: recolecta posibles clientes.
- **Qué hace**: busca negocios en Google Maps (API oficial), buscadores y
  perfiles públicos de Instagram y Facebook: nombre, rubro, ubicación,
  contacto público y sitio web.
- **Reglas**: no juzga ni contacta; en Instagram/Facebook solo perfiles
  públicos; respeta los límites de interacción de Configuración.
- **Trabajo semanal**: 1 «recolección de prospectos».
- **APIs**: Google Maps, Instagram, Facebook.
- **Hoy funciona**: queda *bloqueado* con el motivo hasta que haya API de
  Google Maps; la verificación de esa API sí es real.
- **Falta**: la búsqueda real por rubro y zona (definir rubros y comunas).

### 9. Prospector
- **Rol**: decide si cada negocio es viable.
- **Qué hace**: viable si no tiene web o la tiene caída, desactualizada, con
  errores o mala en celular.
- **Reglas**: entrega viable/no viable, evidencia, puntaje y pitch por rubro;
  nadie es contactado sin tu aprobación.
- **Trabajo semanal**: 1 «análisis de prospectos».
- **APIs**: Google Maps.
- **Hoy funciona**: queda *bloqueado* esperando lo de Crecimiento.
- **Falta**: el análisis real de los sitios (si responde, antigüedad,
  errores, versión móvil) y el puntaje.

### 10. Enriquecedor
- **Rol**: completa la ficha de cada prospecto viable.
- **Qué hace**: teléfono, WhatsApp, Instagram, correo, web y encargado desde
  fuentes públicas, con la fuente de cada dato.
- **Reglas**: sin datos inventados; lo no verificable queda vacío y marcado.
- **Trabajo semanal**: ninguno todavía.
- **APIs**: Google Maps, Instagram.
- **Hoy funciona**: solo su ficha.
- **Falta**: un trabajo después del Prospector y la lógica de búsqueda.

### 11. Licitaciones
- **Rol**: licitaciones de software en Mercado Público.
- **Qué hace**: busca compras de software, sitios y sistemas que calcen con
  Solvatek en todo Chile.
- **Reglas**: avisa con fecha de cierre, monto y requisitos; descarta lo
  imposible; no postula sin tu orden expresa.
- **Trabajo semanal**: ninguno todavía.
- **APIs**: Mercado Público (ticket gratuito en api.mercadopublico.cl).
- **Hoy funciona**: el conector y su verificación real del ticket.
- **Falta**: el trabajo semanal que filtre las licitaciones activas por
  palabras clave y las deje en Aprobaciones.

### 12. Interacción
- **Rol**: calienta cuentas objetivo.
- **Qué hace**: comentarios con valor y respuestas a historias de las cuentas
  de Prospector y Crecimiento.
- **Reglas**: tandas cortas confirmadas por ti, textos únicos por cuenta,
  máx. 20 comentarios al día (Configuración); nada masivo ni de relleno.
- **Trabajo semanal**: ninguno todavía.
- **APIs**: Instagram.
- **Hoy funciona**: solo su ficha.
- **Falta**: trabajo con tandas para aprobar. Ojo: la API oficial solo
  permite comentar/responder en contextos limitados; parte será manual.

### 13. Atención
- **Rol**: clasifica consultas y DMs.
- **Qué hace**: clasifica comentarios, DMs y correos (precio, técnica, saludo,
  spam, reclamo) y redacta la respuesta en tono de marca.
- **Reglas**: respuestas como borrador en Aprobaciones; lo caliente
  (cotización, teléfono, urgencia) se deriva de inmediato a tu WhatsApp.
- **Trabajo semanal**: ninguno (debería ser continuo).
- **APIs**: Instagram, Facebook.
- **Hoy funciona**: solo su ficha.
- **Falta**: leer mensajes vía Meta y crear borradores.

## Ads

### 14. Publicidad
- **Rol**: campañas de Meta Ads creadas en pausa.
- **Qué hace**: propone campañas desde servicios y prospectos y las crea
  siempre EN PAUSA.
- **Reglas**: ninguna campaña se activa ni sube presupuesto sin tu
  aprobación; valida con el Analista de Ads.
- **Trabajo semanal**: ninguno todavía.
- **APIs**: Meta Ads.
- **Hoy funciona**: solo su ficha.
- **Falta**: token de Meta Ads con permisos y la creación de campañas.

## Datos

### 15. Métricas
- **Rol**: insights, ranking e informe semanal.
- **Qué hace**: rankea por alcance y por multiplicador sobre la mediana (no
  por vistas crudas); informa qué temas rindieron.
- **Trabajo semanal**: 1 «informe semanal».
- **APIs**: Instagram, Facebook (insights), Gmail (envío).
- **Hoy funciona**: queda *bloqueado* hasta tener insights de Meta.
- **Falta**: leer insights y armar el informe.

### 16. Analista de Ads
- **Rol**: costo–beneficio de Meta Ads.
- **Qué hace**: CPL, costo por venta, ROAS, CPL máximo sano y semáforo
  escalar/mantener/pausar; simula antes de gastar.
- **Trabajo semanal**: 1 «informe de Ads».
- **APIs**: Meta Ads.
- **Hoy funciona**: la calculadora y el simulador de Analíticas (con números
  que ingresas tú). El informe semanal queda *bloqueado* sin Meta Ads.
- **Falta**: leer las campañas reales.

### 17. Guardián
- **Rol**: QA final de marca y datos.
- **Qué hace**: revisa cada post antes de tus Aprobaciones.
- **Reglas**: bloquea promesas falsas, servicios que no se ofrecen, datos
  incorrectos o marcas de contenido generado; vigila topes anti-baneo.
- **Trabajo semanal**: 3 «revisión del Guardián».
- **APIs**: ninguna.
- **Hoy funciona** (automático): exige imagen y texto, máximo 5 hashtags,
  ninguna marca de contenido generado y que el post no esté ya publicado.
  Si falla, el post queda *bloqueado* con la lista de fallas.
- **Falta**: revisar ortografía, teléfono/WhatsApp/URL contra la config de
  marca y servicios permitidos.

### 18. Reputación
- **Rol**: reseñas y ficha de Google.
- **Qué hace**: detecta reseñas nuevas, redacta respuestas y prepara pedidos
  de reseña a clientes reales.
- **Reglas**: respuestas como borrador; aviso inmediato ante reseñas
  negativas; prohibido inventar reseñas.
- **Trabajo semanal**: ninguno todavía.
- **APIs**: ninguna (Google Business Profile necesita autorización de Google
  y aún no está en Conectores).
- **Hoy funciona**: solo su ficha.
- **Falta**: el conector de Google Business Profile.

---

## Resumen para priorizar

| Funciona hoy | Bloqueado por una API | Solo ficha (sin trabajo) |
|---|---|---|
| Orquestador, Diseñador*, Redactor*, SEO*, Guardián, Publicador (sin envío real), Analista de Ads (calculadora) | Crecimiento, Prospector (Google Maps) · Métricas (Meta) · informe de Ads (Meta Ads) | Carruseles, Tendencias, Enriquecedor, Licitaciones, Interacción, Atención, Publicidad, Reputación |

\* con contenido fijo de 3 temas; aún no generan contenido nuevo cada semana.
