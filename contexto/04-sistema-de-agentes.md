# Sistema de agentes — Worker `solvatek-social-agents`

Última actualización: 2026-12-04 23:05 UTC. Fuentes: código del repo
`x0d3x/solvatek-social-agents` en `main` (commit `68db83e`), versión
desplegada `7b2db732` (2026-12-04 22:40 UTC) y lectura de KV y D1 de
producción por la API de Cloudflare el 2026-12-04.

## Piezas

- Panel: https://solvatek-social-agents.cferrerbickell.workers.dev (login;
  usuario y clave como secretos `USUARIO_PANEL` / `CLAVE_PANEL`).
- Bindings: D1 `DB` (base `solvatek-social-agents`), KV `CONTROL`, `AI`
  (generador de imágenes de Cloudflare), `ASSETS` (carpeta `panel/`), variable
  `URL_PUBLICA`.
- Pestañas del panel: Oficina (vista isométrica y Lista), Aprobaciones, Cola y
  calendario, Analíticas, Contactos («Clientes que quieren contactarte»),
  Conectores, Configuración, Log, Errores.
- Crons: `*/30 * * * *` (piezas pendientes, publicación, comentarios,
  métricas) y `0 12 * * 1` (lunes ~09:00 Santiago: plan semanal con los temas
  que mejor rinden primero, búsqueda de clientes, seguidores, radar e informe).

## Roster

HECHO y desplegado (2026-12-05, versión `41e55113`): **20 agentes**: los 17
de abajo más **Casos de éxito**, **Correo** (DESHABILITADO) y **WhatsApp**
(DESHABILITADO), según las reglas B.8 y el roster pedido (Licitaciones salió
por pedido de Carlos, PR #15).

En el código, sin desplegar (2026-12-05): **22 agentes**, los 20 más
**Historias** y **Vigía** (ver más abajo).

| Agente | Zona | Qué hace | Qué aplica (texto del panel) |
|---|---|---|---|
| Orquestador | Central | Planifica la semana y reparte tareas | 3 posts por semana con la cadena Diseñador → Redactor → SEO → Guardián, un anuncio semanal y las tareas de Crecimiento, Prospector, Métricas y Analista de Ads |
| Diseñador | Diseño | Genera las piezas de imagen | Pieza por tema con el titular dentro; atiende los encargos de Publicidad |
| Redactor | Contenido | Copys, títulos y hashtags | Máximo 5 hashtags, sin repetir textos (anti-duplicados) |
| SEO | Contenido | Keywords y descubribilidad | Revisa cada borrador contra su keyword |
| Publicador | Publicación | Inspector final y publicación vía API oficial de Meta | 2 posts/día, 4 h entre posts, 09:00–21:00, anti-duplicados |
| Crecimiento | Ventas | Recolecta posibles clientes en Google Maps | Entrega la lista al Prospector; no contacta a nadie, no analiza perfiles de Instagram ni Facebook, no lee seguidores y no sigue a nadie (eso lo hace Carlos a mano, 2026-12-05) |
| Prospector | Ventas | Analiza lo recolectado | Viable / no viable, evidencia, oferta y pitch |
| Atención | Ventas | Clasifica consultas y DMs | Borradores en Aprobaciones; deriva lo urgente a WhatsApp |
| Métricas | Datos | Insights, ranking e informe semanal | Informe al Orquestador para el plan siguiente |
| Analista de Ads | Datos | Costo–beneficio de Meta Ads | Semáforo por campaña y simulación antes de gastar |
| Publicidad | Ads | Campañas de Meta Ads creadas en pausa | Encarga la pieza al Diseñador; nada se activa sin aprobación de Carlos |
| Guardián | Datos | QA final de marca y datos | Bloquea promesas falsas, servicios no ofrecidos y marcas de contenido generado |
| Tendencias | Contenido | Tendencias del rubro | Propone temas; el radar de competencia corre los lunes |
| Carruseles | Diseño | Carruseles educativos | Láminas 1080×1350 (sin publicación de carruseles por ahora) |
| Enriquecedor | Ventas | Completa la ficha de cada prospecto | Sin datos inventados |
| Interacción | Ventas | Responde comentarios de Instagram | Textos fijos revisados, máx. 30 al día (`TOPE_COMENTARIOS_DIA`) |
| Reputación | Datos | Reseñas y ficha de Google | Borradores; prohibido inventar reseñas |

Roster pedido: 21 agentes (versión `4f9501e8`). Licitaciones se quitó por
pedido de Carlos el 2026-12-04 (PR #15); Casos de éxito, Correo y WhatsApp,
que la fusión (PR #17) no trajo, volvieron a `main` el 2026-12-05. Correo y
WhatsApp aparecen en el panel como «deshabilitado»: no reciben trabajo, no
se pueden pausar y no se conectan a nada.

Los textos «qué aplica» del panel se actualizaron en `main` el 2026-12-05
(Orquestador, Publicador, Interacción, SEO y Guardián) para reflejar que lo
orgánico es automático y que Interacción responde comentarios sola.

## Pausa por agente y «Trabaja con» (desplegado el 2026-12-05 en `6a61a5b0`; Publicidad en pausa en producción)

- Cada agente se puede pausar o reanudar desde su detalle en el panel (KV
  `agentes_pausados`). Un agente pausado no avanza su trabajo; el resto
  sigue. Pausar Publicidad detiene toda la cadena del anuncio (no encarga al
  Diseñador ni envía trabajo al Redactor ni al Guardián). Pausar al
  Publicador, Interacción, Métricas, Crecimiento o Prospector detiene
  también su tarea del cron.
- Pedido de Carlos (2026-12-04): pausar Publicidad porque aún no se harán
  ads.
- Con Publicidad en pausa, el Diseñador, el Redactor y el Guardián siguen
  con los posts de redes sociales; solo esperan los trabajos del anuncio, y
  su detalle lo avisa.
- Prompts de cada agente (pestaña Agentes): el «Original» del código más
  los que guarde Carlos (hasta 20 por agente, máx. 8.000 caracteres cada
  uno, con nombre). Arriba de la ficha hay un selector «Prompt que usa este
  agente» con el botón «Usar el seleccionado». Guardar un prompt nuevo no lo
  activa, salvo que se marque «Usarlo apenas lo guarde». Los guardados se
  editan en su lugar (nombre y texto, «Guardar cambios»); el original no se
  edita. El que está en uso y el original no se pueden borrar. KV
  `prompts:<id>` = `{versiones:[{id,nombre,texto,creado,editado?}], activo}`
  (`activo` = "original" o el id de una versión). Rutas: `POST
  /api/agente/prompt` (guardar; `usar:true` lo activa),
  `/api/agente/prompt/editar`, `/api/agente/prompt/usar`,
  `/api/agente/prompt/borrar`. `promptEnUso()` en `worker/src/index.js` da el
  texto en uso. Hoy ningún agente lo lee todavía al trabajar.
- Pestaña **Prospectos** (2026-12-05): cuentas de Instagram y Facebook que
  siguen a la competencia, pegadas a mano por Carlos (una por línea: @usuario,
  usuario o link). La API de Meta no entrega listas de seguidores (ni de
  cuentas ajenas ni de la propia; solo `followers_count`), y las condiciones
  de Meta prohíben recolectarlas de forma automática, así que el sistema no
  las recolecta. Estados: pendiente / seguido / descartado; avisa al pasar
  los topes de Configuración (`maxSeguirDia`, `maxSeguirHora`). KV
  `seguidores:competencia` (máx. 5.000). Rutas: `GET /api/seguidores`, `POST
  /api/seguidores/agregar`, `/api/seguidores/estado`, `/api/seguidores/borrar`.
  Código en `worker/src/seguidores.js`.
- Configuración → «Crecimiento — competencia y seguimiento a mano»: lista de
  cuentas de Instagram de la competencia (`config.crecimiento.competidores`,
  máx. 30; la usan Prospectos y el radar de los lunes) y rubros
  (`config.crecimiento.rubros`, máx. 10; Prospectos arma búsquedas con
  ellos). Los topes de cuentas seguidas son para el seguimiento manual.
  «Respuestas automáticas a comentarios por día» (`maxComentariosDia`) sí lo
  aplica Interacción, sin pasar de 30.
- Agente **Historias** (21.º agente, 2026-12-05): una historia de Instagram
  por tema de la semana. Cadena `encargo_historia` (Historias) →
  `pieza_historia` (Diseñador, Gemini 9:16 con la frase dentro) →
  `revision_historia` (Guardián: imagen, frase ≤ 60, sin promesas ni marcas)
  → `publicacion_historia` (Publicador). Orgánico: no espera aprobación. Se
  sube con `media_type=STORIES` (`ejecutarHistorias()`), una al día como
  máximo, en los días y horario de Configuración y con 4 h desde la anterior
  (KV `historias:fechas`). Queda en el historial con `formato: "historia"`;
  sus comentarios no se leen.
- Agente **Vigía** (22.º agente, zona Datos, 2026-12-05): lee la cuenta en
  Meta cada hora (`ejecutarVigia()`, `worker/src/vigia.js`): posts y
  comentarios de Instagram, historias activas, posts de Facebook y el cupo
  de publicación de la API (`content_publishing_limit`, 50 en 24 h). Cuenta y
  avisa el riesgo de bloqueo: ok / atención / riesgo (más posts al día o a la
  semana que los topes, más de 3–5 historias, cupo ≥ 50 % / 80 %, respuestas
  en el tope, posts con menos horas de las configuradas, texto repetido en
  7 días). Guarda KV `vigia:informe` y `vigia:captions`; avisa en Log y, si
  hay riesgo, en Errores, una sola vez por cada cambio de alertas. Solo lee:
  funciona aunque el sistema esté en pausa. En Analíticas: «Vigía — riesgo
  de bloqueo» con el semáforo, los conteos y «Revisar la cuenta ahora»
  (`GET /api/vigia`, `POST /api/vigia/revisar`).
- Umbrales del Vigía (análisis del 2026-12-05, Configuración → «Vigía»):

  | Dato | Fuente | Veredicto | Uso en el Vigía |
  |---|---|---|---|
  | Cupo de publicación de la API | Docs de Meta (Content Publishing, `content_publishing_limit`) | CONFIRMADO, pero los docs dicen 50 en una página y 100 en otra; la API informa el total en vivo (`quota_total`, hoy 50) | riesgo ≥ 80 %, atención ≥ 50 % (editable) |
  | Historias, reels y carruseles en ese cupo | Blog de Meta 2023 (subió el cupo de 25 a 50 «para todos los tipos») | CONFIRMADO; un carrusel cuenta como 1 | sin tope propio para historias (se quitó «> 3 / > 5 historias», era inventado) |
  | Solo JPEG para publicar imágenes | Docs de Meta (Content Publishing) | CONFIRMADO | el Publicador convierte a JPEG |
  | Máximo 5 hashtags por post o reel en Instagram | Anuncio de Instagram en Threads, 18-12-2025 (Social Media Today) | CONFIRMADO para el texto del post; se aplica de a poco | atención si un post pasa de 5 |
  | Spam: frecuencia «muy alta» y contenido repetido | Política de spam de Meta (transparency.meta.com) | CONFIRMADO, sin números | texto repetido en 7 días (IG y FB) = riesgo |
  | Posts por día o semana que causan bloqueo | Ninguna fuente oficial | REFUTADO como número: Meta no lo publica | pasar el plan propio = atención, no riesgo |
  | Comentarios por hora o día (12–14/h, 200/día, etc.) | Blogs de terceros, cifras contradictorias | REFUTADO: folclore, no oficial | tope propio de respuestas (máx. 30) = atención |
  | Límites de llamadas (4.800 × impresiones en 24 h) | Docs de Meta (rate limiting) | CONFIRMADO, pero lejos de lo que usa el sistema | no se vigila |
- Respuestas automáticas variadas (2026-12-05): Interacción tiene 6
  versiones por tipo de comentario (comercial, consulta, positivo, general;
  `RESPUESTAS` en `worker/src/interaccion.js`) y usa la menos repetida del
  día. KV `comentarios:registro` guarda `usos` por versión y se reinicia cada
  día. El Vigía avisa «atención» si una misma respuesta pasa de 3 usos en el
  día.
- Anti-repetidos antes de publicar: el Publicador lee la cuenta y no sube un
  post si el mismo tema salió en los últimos 7 días (historial) o si su texto
  ya está en Instagram; lo deja `bloqueado` con el motivo y el link del post
  existente. Si el Vigía vio riesgo hace menos de 2 h, o no puede leer la
  cuenta, el post espera. Historias hace lo mismo con el tema de la historia.
- Revisión antes del diseño (pedido de Carlos, 2026-12-08): antes de que el
  Diseñador haga la pieza de un post, el Guardián revisa que el post no exista
  ya (`revisarAntesDeDisenar` en `worker/src/index.js`, `postRepetido` en
  `worker/src/vigia.js`). Compara el titular, que va dentro de la imagen, y el
  texto del Redactor con:
  - los textos de Instagram que leyó el Vigía (`vigia:captions`);
  - los titulares y textos del historial de Métricas (desde esta versión, cada
    post publicado guarda su titular y su texto);
  - los textos originales de los temas ya publicados;
  - los hashes de lo ya publicado;
  - los otros posts de la semana.

  Si el post existe, se quita esa versión: el texto repetido y, si el
  Diseñador ya la había hecho, su imagen. El Redactor (Gemini) escribe un
  titular y un texto nuevos, que no pueden repetir nada de lo anterior, y la
  cadena vuelve a empezar desde el Diseñador sin cambiar el orden de la cola.
  Si no hay Redactor (sin clave de Gemini o con el Redactor en pausa), la
  pieza queda `bloqueado` («Revisión antes del diseño: …») y no se diseña; se
  reintenta en cada ronda. Queda en el Log como cambio del Guardián. El
  Simulador muestra el paso «Guardián: antes del diseño».
- Cargar en Aprobaciones (pedido de Carlos, 2026-12-08): botón «Cargar lo
  que está en cola» en la pestaña Aprobaciones (`POST /api/aprobaciones/cargar`,
  `cargarEnAprobacion` en `worker/src/index.js`). Para los posts y las
  historias de la semana, aunque los agentes estén en pausa:
  1. corre la revisión antes del diseño (los repetidos se borran y el Redactor
     escribe una versión nueva);
  2. el Diseñador genera las imágenes y el Guardián las revisa;
  3. el post o la historia queda `esperando_aprobacion` en vez de ir solo al
     Publicador.

  No publica nada y no cambia las pausas: lo aprobado sale cuando el Publicador
  esté activo (con el sistema en pausa no se puede aprobar). El anuncio no
  entra. Corre en segundo plano (genera imágenes) y deja el resumen en el Log.
  Las semanas siguientes siguen la regla B.1 (lo orgánico no espera
  aprobación) salvo que se vuelva a usar el botón. Aprobaciones muestra
  también las historias como tarjeta.
- Formato de imagen: Instagram solo publica JPEG (Facebook acepta más,
  pero sale el mismo archivo). El Publicador lee la imagen, reconoce su
  formato real por sus primeros bytes (`worker/src/formato-imagen.js`) y, si
  no es JPEG (PNG de Gemini, PNG de `assets/`), guarda una copia convertida
  con Cloudflare Images (binding `IMAGES`) en KV `imagen:jpg-<id>` (7 días,
  se borra al publicar) y manda a Meta `/media/jpg-<id>`. Si no se puede
  convertir, el post o la historia espera y queda en Errores. `/media`
  responde con el tipo real del archivo.
- Pestaña **Simulador** (2026-12-05, versión «real»): solo simula al pulsar
  «Simular producción»; entrar a la pestaña muestra la última simulación
  (KV `simulacion:actual`, 14 días). Cada simulación arma la semana siguiente
  a la última simulada (KV `simulador:n`) con `crearPlanSemanal`: otros
  temas, textos, hashtags, historias y anuncio, y pasa todo por los mismos
  pasos que producción. El Diseñador genera las imágenes de verdad, una por
  llamada (`POST /api/simulador/imagen`), con los mismos prompts y motores
  (Gemini, FLUX de respaldo); se guardan como `imagen:sim-<id>-<pieza>` y se
  borran en la simulación siguiente. Los 3 temas con imagen fija
  (`assets/`) usan esa imagen, igual que en producción. Comentarios de
  prueba al azar (`POOL_COMENTARIOS`). Nada se publica ni se envía a Meta.
  Rutas: `GET /api/simulador`, `POST /api/simulador/nueva`,
  `POST /api/simulador/imagen`.
  **Agentes activos en la simulación** (pedido de Carlos, 2026-12-05): la
  simulación activa, solo para ella, a los agentes de una semana real
  (`AGENTES_SIMULACION`: Orquestador, Diseñador, Redactor, SEO, Guardián,
  Publicador, Historias, Publicidad, Vigía, Interacción). La cola simulada
  corre la misma cadena de producción (`avanzarCola`, sin pausas) y vuelve a
  correr después de cada imagen: cada pieza muestra «Cadena de agentes» y
  «Se publicaría» (solo la frenan el Vigía, el Guardián, el Publicador, la
  repetición o una imagen que no se generó). Las pausas reales (KV `pausado`
  y `agentes_pausados`) no se tocan; el panel muestra qué agentes se
  activaron y qué frena hoy a producción. El Vigía solo lee la cuenta, y
  solo si su informe tiene más de 2 h y hay token de Meta. La simulación
  guarda su cola (`trabajos`); una simulación anterior a este cambio pide
  simular de nuevo.
- Las piezas de historia se generan en 9:16 (antes Gemini recibía 4:5 para
  todo).
- Se quitó la lista «Cuentas para seguir» de Analíticas y su generación
  (`construirListaSeguir`): seguir cuentas y analizar seguidores lo hace
  Carlos a mano desde la pestaña Prospectos.
- Imágenes de Gemini (`promptPiezaMarca` en `worker/src/publicacion.js`):
  posts, anuncios e historias llevan texto dentro (titular, bajada con el eje
  del tema y «solvatek.cl»), la paleta de solvatek.cl (#171310, #FF5C00,
  blanco) y el rubro de Solvatek. Formatos: post y anuncio 4:5, historia 9:16.
- Aprobaciones: botón «Vaciar aprobaciones» que borra de la cola lo que espera
  decisión junto con el resto de su post o anuncio (usa
  `/api/trabajos/borrar`); el historial de decisiones se conserva.
- Analíticas: «Agentes activos» cuenta 0 con el sistema en pausa y descuenta
  los agentes en pausa o deshabilitados; la tabla «Publicadas en Instagram y
  Facebook» sale del historial de Métricas con el link de cada post.
  Métricas trae el `permalink` de los posts guardados con el link del perfil
  y marca `noExiste` los que Meta ya no encuentra. El registro de
  publicaciones de D1 ahora guarda el link también cuando la fila ya existía.
- Pestaña **Agentes**: por agente, cómo trabaja, su prompt de instrucción,
  el prompt real que envía al generador (Diseñador y Publicidad), tus
  instrucciones (KV `instrucciones:<id>`, editables para los 17) y el botón de
  pausa. Hoy las instrucciones se aplican al Diseñador y a Publicidad; las de
  los demás quedan guardadas porque trabajan con reglas fijas del código.
- El detalle de cada agente muestra «Trabaja con»: los agentes con que
  colabora y para qué (`TRABAJA_CON` en `worker/src/cola.js`).

## Flujo de una pieza (versión `7b2db732`)

1. El lunes el Orquestador arma el plan: 3 temas de 15 (los que mejor
   rindieron primero, el resto rota por semana) y un anuncio.
2. Por tema: Diseñador (pieza con el titular) → Redactor (copy y hashtags) →
   SEO (keyword) → Guardián (revisión). Los temas con imagen propia usan su
   plantilla; los demás los genera el Diseñador.
3. En `main` desde 2026-12-05 (regla B.1): cada pieza orgánica terminada pasa
   sola a «aprobado» y, cuando las 4 piezas del tema están listas, el post
   queda «aprobado» sin pedir aprobación. Solo el anuncio (sus piezas y la
   campaña) espera la aprobación de Carlos en Aprobaciones.
4. El post «aprobado» entra a la cola del Publicador (inspector final), que
   intenta publicarlo en cada ronda de 30 minutos.
5. Veredicto del Publicador (`veredictoPublicador`): titular de hasta 90
   caracteres; copy de 40 a 2.200 con primer renglón de 10–130 caracteres; 3 a
   5 hashtags válidos; imagen; texto de la imagen igual al titular; paleta
   #FF5C00 y #171310; sin frases prohibidas, marcas de contenido generado ni
   servicios no ofrecidos; sin duplicado por hash.
6. Si falla por la imagen, se regenera (máximo 3 generaciones); si falla por
   texto o tras la tercera, la pieza queda BLOQUEADA con el motivo en Errores.
7. Intervalos (`LIMITES`): máximo 2 por día, 4 h entre posts, 09:00–21:00
   America/Santiago; error de límite de Meta (subcódigo 2207042) → pausa
   automática de 24 h (`pub:registro`).
8. Publicación real: Instagram en dos pasos (crear contenedor con la imagen
   pública `URL_PUBLICA/media/<id>` + `media_publish`, luego permalink) y
   Facebook con foto en la Página. Graph API v21.0.
9. Tras publicar: se guardan enlace e ids, se borra la imagen generada y se
   anota en `metricas:historial` para que Métricas la mida.

HECHO y desplegado (2026-12-05, versión `41e55113`): la regla B.1 se cumple.
El sistema y los 20 agentes quedaron EN PAUSA por orden de Carlos.

## Motores de imagen

- En `main` desde 2026-12-05 (pedido de Carlos): **Principal: Gemini** con la
  API pegada en Conectores (`clave:gemini`). La cuota gratuita de imágenes de
  Gemini es cero: sin facturación responde 429.
- Respaldo: FLUX.1 schnell de Cloudflare (binding `AI`, sin clave), solo si
  Gemini falla o no hay API.
- Desplegado en `41e55113` (2026-12-05).
  Facturación de Gemini: ACTIVA (prueba de imagen exitosa en producción el
  2026-12-05 06:26 UTC).
- Estado en producción: «sin verificar» que FLUX genere bien. El registro de
  errores de la versión anterior (KV `errores`, 2026-12-04 21:30–22:30 UTC)
  muestra piezas bloqueadas con «ningún motor pudo generarla».

## Archivo de imágenes en GitHub

- Las imágenes generadas viven en KV `imagen:<id>` (máx. 30 días).
- Con el conector «GitHub (archivo de imágenes)» con token, cada 3 días la
  ronda de cada 30 minutos copia al repositorio `x0d3x/solvatek-social-agents`,
  rama `archivo-imagenes`, carpeta `imagenes/<semana>/<id>.<ext>`, las
  imágenes cuyo post ya se publicó o rechazó, y recién después las borra de
  Cloudflare. Las que esperan aprobación, publicación o la campaña (anuncios)
  se quedan. Si GitHub falla no se borra nada: va a Errores y se reintenta en
  6 horas. Código: `worker/src/archivo.js`.
- Sin token de GitHub sigue la regla anterior: se borran al publicar, sin
  archivo.
- `POST /api/archivo/imagenes` lo corre al tiro; «Verificar APIs» prueba que
  el token pueda escribir en el repositorio.
- La rama `archivo-imagenes` no tiene código y no se mezcla con `main`.

## Prospector y CRM

- Google Places (`clave:google-maps`): rubros y zonas rotativos por semana
  (`RUBROS_PROSPECCION`, `ZONAS_PROSPECCION`: Concón y sectores de Santiago).
- Enriquecimiento desde la web del negocio (teléfono, Instagram, correo solo
  si la web lo publica) y evaluación del sitio (sin web, caída,
  desactualizada).
- Oferta por prospecto (web nueva / mejorar web / software de gestión) y
  beneficio.
- CRM en KV `prospectos`: estados nuevo, contactado, respondio, reunion,
  descartado; aviso de seguimiento a los 3–4 días en «contactado».
- Botón «Buscar clientes ahora» en Analíticas. Ya no arma listas para
  seguir: eso se hace a mano en Prospectos.

## Métricas, radar e informe

- `metricas:historial`: cada publicación real y su medición (alcance,
  interacciones), medida cada 30 minutos.
- Ranking de temas (`resumenRendimiento`, `temasGanadores`) que prioriza el
  plan del lunes.
- Radar de competencia los lunes con las cuentas de Configuración →
  Crecimiento (`config.crecimiento.competidores`; por defecto defontana, buk,
  chipax, kibernum, sonda.latam). Solo datos públicos de business_discovery.
- Informe semanal (KV `informe`) los lunes.

## Pestaña «Clientes que quieren contactarte» (Contactos)

Mensajes completos del formulario de solvatek.cl (solo país CL; KV
`contactos_web`, máximo 200) y estadísticas de visitas de Chile por origen (KV
`web:visitas`). Todo se escapa antes de pintarse.

## Log

- Pestaña Log: todo lo que pasa en el sistema, lo más nuevo primero, con
  filtro por tipo, «ver detalle» por registro y botón «Descargar log» (JSON).
- Tabla `registro_log` en D1 (creada en producción el 2026-12-05; el Worker
  también la crea si falta). Guarda los
  últimos 5.000 registros (`MAX_LOG` en `worker/src/log.js`).
- Tipos: `cambio` (cada POST a `/api/*` hecho desde el panel, con lo pedido y
  el código de respuesta; si falló dice «no se aplicó» y el motivo),
  `sesion` (entrar y salir), `error` (todo lo que va a Errores),
  `publicacion` (cada post publicado con sus links) y `sistema` (cada ronda
  programada). Los mensajes del formulario de solvatek.cl quedan como
  `cambio` con origen «sitio web», sin su contenido.
- Nunca se guardan claves: los campos cuyo nombre parece clave, token,
  secreto o contraseña se reemplazan por `[oculto]` y el texto pasa además
  por `tacharSecretos`. No se registran `/api/web/visita` ni `/api/errores`.
- Ruta: `GET /api/log?tipo=&limite=` (límite máximo 2.000).

- «Descargar zip y borrar todo» (2026-12-05): el panel pide todo el log
  (`GET /api/log/exportar`, del más antiguo al más nuevo), confirma, arma en
  el navegador un zip con `log-solvatek-<fecha>.json` y `.csv` y lo
  descarga; recién después llama a `POST /api/log/borrar` con `hastaId`, que
  borra solo lo descargado (lo que entró después se conserva). El borrado
  queda anotado en el propio log.

## Errores

- Tabla `errores` en D1 (pestaña Errores con contador en el menú).
- La versión anterior guardaba sus errores en la clave KV `errores`; esos
  registros NO aparecen en la pestaña nueva.

## Estado verificado en producción (2026-12-04 ~23:05 UTC)

- Sistema NO pausado (KV `pausado` = 0).
- Publicaciones reales hechas por la versión anterior el 2026-12-04: dos, a
  las 12:00:53 y 16:00:55 UTC (09:00 y 13:00 Santiago), ambas del tema
  «Páginas web que venden», con enlace a Facebook y enlace genérico al perfil
  de Instagram (sin permalink del post).
- D1 marca 3 posts como «publicado» del 2026-12-04 05:30 UTC sin URL: son
  marcas del panel antiguo, no publicaciones reales en Meta («sin verificar»
  en Meta).
- Interacción falla al responder comentarios: Meta responde «(#100) Missing
  Permission» (el token no tiene el permiso de gestionar comentarios).
