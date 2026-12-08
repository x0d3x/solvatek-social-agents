# Pendientes

Última actualización: 2026-12-08 (`main` hasta el PR #45 desplegado como `752e57a5`; los 22 agentes en pausa, KV `pausado` = 1).

## Decisiones de Carlos frente al código (DISCREPANCIAS)

Las D1, D2, D4, D6 y D7 quedaron resueltas en `main` el 2026-12-05 (PR #26).
Desplegadas el 2026-12-05 en la versión `41e55113`, con el sistema y los 20 agentes EN PAUSA por orden de Carlos.

| # | Tema | Detalle | Estado |
|---|---|---|---|
| D1 | Publicación orgánica | Regla B.1: automática sin aprobación; solo los ADS se aprueban. | HECHO en `main`: lo orgánico pasa solo al Publicador (inspector final); el anuncio y su campaña siguen esperando aprobación. Desplegado en `41e55113` (en pausa) |
| D2 | Roster | Regla: 21 agentes, con Correo y WhatsApp deshabilitados. | HECHO en `main`: 20 agentes (vuelven Casos de éxito, Correo y WhatsApp; estos dos «deshabilitado»). Licitaciones salió por pedido de Carlos (PR #15). Desplegado en `41e55113` (en pausa) |
| D3 | Qué código manda | Regla C.2. | CERRADO: manda `main`; todo despliegue sale de ahí con el «sí» de Carlos |
| D4 | Google Calendar | Excluido (regla B.10). | HECHO en `main`: conector y menciones quitados del código y los documentos. Desplegado en `41e55113` (en pausa) |
| D5 | Errores en el menú | Regla C.5. | CERRADO: «Errores» es pestaña propia del menú |
| D6 | Textos de agentes | «Qué aplica» del panel. | HECHO en `main`: Orquestador, Publicador, Interacción, SEO y Guardián actualizados |
| D7 | Menciones prohibidas | `docs/04-conectores-y-apis.md` nombraba a un asistente en la columna Estado (regla A.4). | HECHO: corregido |
| D8 | Errores antiguos | Los errores de la versión anterior están en la clave KV `errores` y no se ven en la pestaña Errores (D1). | Decidir si se migran o se descartan |

## Pendientes operativos

| Pendiente | Desde | Estado |
|---|---|---|
| Confirmar si la facturación de Gemini quedó activa o a medias | 2026-12-04 | HECHO 2026-12-05: Carlos generó una imagen de prueba con Gemini desde el panel en producción (Log 06:26:01 UTC, respuesta 200). La facturación de imágenes está activa |
| Verificar la primera publicación real (desde las 09:00 del 2026-12-04) | 2026-12-04 | HECHO parcial: 2 posts reales (12:00:53 y 16:00:55 UTC), ambos del tema «Páginas web que venden» (tema repetido el mismo día: revisar anti-duplicados); falta verificarlos a la vista en Instagram. El tema repetido ahora lo bloquea el Publicador (historial de 7 días y textos ya publicados en la cuenta) |
| Confirmar las cuentas del radar de competencia (defontana, buk, chipax, kibernum, sonda.latam) | 2026-12-04 | ahora se editan en Configuración → Crecimiento; por confirmar con Carlos |
| Responder comentarios: error «(#100) Missing Permission» | 2026-12-04 | Causa: al token de Meta le falta el permiso `instagram_manage_comments`. Carlos genera un token nuevo que lo incluya y lo pega en Conectores. El sistema ahora se detiene al primer error de permiso por ronda |
| Comentarios de la publicación 18291658516295825 | 2026-12-04 | Meta responde que no existe: el post fue borrado de Instagram o no es de la cuenta. Ahora queda marcada y no se vuelve a pedir |
| Agregar «historias» y «vigia» a `agentes_pausados` al desplegar | 2026-12-05 | HECHO 2026-12-05: KV `agentes_pausados` con los 22 agentes y `pausado`=1. Desplegado `main` (PR #29, #30 y #31) en la versión `4b5e0135` con el «sí» de Carlos, con el binding `IMAGES` activo. Carlos usará el Simulador para probar. El Vigía en pausa no corre solo; «Revisar la cuenta ahora» sí funciona |
| Formato de imagen para publicar | 2026-12-05 | HECHO en el código: el Publicador reconoce el formato real de la imagen y convierte a JPEG lo que no lo sea (Cloudflare Images, binding `IMAGES`, 5.000 conversiones gratis al mes). Al desplegar, verificar que la cuenta acepte el binding de Images; sin él, un post en PNG espera y queda en Errores |
| Posts «Sistema de gestión para tu empresa» y «Que te encuentren en Google» (semana 2026-11-30) | 2026-12-05 | D1 los marca `publicado` desde el 2026-12-04 05:30 UTC (versión anterior, al aprobarlos de noche), sin link y sin estar en el historial de Métricas: no subieron a Meta. Su hash quedó en `publicaciones`, así que el anti-duplicados no los vuelve a subir esta semana. Con «Revisar la cuenta ahora» del Vigía se confirma qué hay en Instagram. El plan del lunes 2026-12-07 trae temas nuevos |
| Cola de la semana 2026-11-30 sin historias | 2026-12-05 | se creó antes del agente Historias; el plan del lunes 2026-12-07 ya las trae. El Simulador muestra las del plan mientras tanto |
| Método de pago de la cuenta publicitaria «Solvatek.cl» | 2026-12-04 | lo agrega Carlos cuando decida publicar ads |
| Revalidar el token de Meta Ads | 2026-12-04 | hacia 2027-02-02 (~60 días) |
| Renovar el acceso a datos de Meta | 2026-12-04 | hacia marzo de 2027 |
| Cambiar la clave del panel (débil) | registrado al 2026-12-04 | sin cambiar |
| Credencial de Google Calendar a medias | registrado al 2026-12-04 | excluida (regla B.10); el conector ya no está en `main` |
| Permiso de Meta para responder comentarios | 2026-12-04 | Interacción recibe «(#100) Missing Permission»: el token necesita el permiso de gestionar comentarios |
| FLUX en producción | 2026-12-04 | verificar que genere piezas; la versión anterior registró «ningún motor pudo generarla» |
| Secretos `GEMINI_API_KEY` y `META_PAGE_TOKEN` sin uso en `7b2db732` | 2026-12-04 | decidir con Carlos si se borran |
| Claves KV desconocidas `img:prueba`, `img:prueba:mime`, `trabajo_prueba` | 2026-12-04 | no borrar sin preguntar |
| Código fuente del sitio y `build/make_en.py` fuera de GitHub | 2026-12-04 | solo existe la versión desplegada; la copia del Escritorio es de 2026-09-29 |
| Descripción antigua del sistema con 13 agentes | 2026-12-04 | no se encontró en este PC ni en el repo |
| HECHO 2026-12-05: desplegados PR #19, #20, #22 y #23 (versión `6a61a5b0`), tabla `registro_log` creada en D1 y Publicidad en pausa (KV `agentes_pausados`) | 2026-12-05 | cerrado |
| HECHO 2026-12-05: desplegada `cd5d32b7` (= `main` en PR #25, prompts guardados por agente) | 2026-12-05 | cerrado |
| HECHO 2026-12-05: desplegada `c25d84e1` (= `main` en PR #38) con el «sí» de Carlos: Simulador real con los agentes activos solo en la simulación y sin publicar nada (PR #33, #34, #37 y #38), aviso al rechazar en pausa, zip y borrado del Log (PR #35), borrar el post completo en Aprobaciones (PR #36). KV `pausado`=1 y los 22 agentes en pausa, verificados antes y después. La simulación guardada antes del despliegue es de la versión anterior: pulsar «Simular producción» | 2026-12-05 | cerrado |
| HECHO 2026-12-07: desplegada `e2de41a7` (= `main` en PR #41) con el pedido de Carlos: publicaciones nuevas y más completas, filtro humano y prompt Pro del Diseñador (PR #40); contador de la próxima publicación y estado «Esperando» en el encabezado (PR #41). Sin cambios en D1 ni bindings nuevos; `node --test`: 134 de 134. KV sin tocar, igual antes y después: los 22 agentes en `agentes_pausados` y `pausado` = 0 (antes figuraba en 1: se cambió fuera de este despliegue) | 2026-12-07 | cerrado |
| HECHO 2026-12-07: desplegada `e2d0480d` (= `main` en PR #43) con el «sí» de Carlos: en pausa, el contador del encabezado muestra el tiempo al próximo turno y aclara que no sale nada mientras el Publicador esté en pausa (PR #43, `panel/timer.js`). Sin cambios en D1 ni bindings; `node --test`: 135 de 135. KV sin tocar, igual antes y después: los 22 agentes en `agentes_pausados` y `pausado` = 0 | 2026-12-07 | cerrado |
| HECHO 2026-12-08: desplegada `752e57a5` (= `main` en PR #45) con el «sí» de Carlos: revisión antes del diseño. Antes de que el Diseñador haga la pieza de un post, el Guardián compara el titular y el texto del Redactor con Instagram, el historial, lo ya publicado y los otros posts de la semana; si existe, se quita esa versión y el Redactor escribe una nueva (sin Redactor, la pieza queda bloqueada). Sin cambios en D1 ni bindings; `node --test`: 141 de 141. KV sin tocar, igual antes y después: los 22 agentes en `agentes_pausados` y `pausado` = 1 (el 2026-12-07 estaba en 0: se cambió fuera de este despliegue) | 2026-12-08 | cerrado |
| Gemini como motor principal de imágenes | 2026-12-05 | HECHO en `main` (PR #26): Gemini primero y FLUX de respaldo. Necesita la API de Gemini en Conectores CON facturación activa (sin ella, Gemini responde 429 y se usa FLUX). Desplegado en `41e55113` (en pausa) |
| HECHO 2026-12-05: desplegado PR #26 (versión `41e55113`) con el «sí» de Carlos. Antes del despliegue se pausó TODO por su orden: KV `pausado` = 1 y `agentes_pausados` = los 20 agentes | 2026-12-05 | cerrado |
| Reanudar el sistema y los agentes | 2026-12-05 | solo por orden de Carlos. Al reanudar, lo orgánico se publica SOLO (regla B.1); conviene reanudar primero el sistema y después agente por agente |
| Token de GitHub para el archivo de imágenes | 2026-12-05 | Carlos crea un token fine-grained con «Contents: Read and write» solo en `x0d3x/solvatek-social-agents` y lo pega en Conectores → «GitHub (archivo de imágenes)». Sin él, las imágenes se siguen borrando al publicar sin archivo |
| Que los agentes usen el prompt en uso | 2026-12-05 | ya se elige cuál prompt está en uso (KV `prompts:<id>`), pero hoy ningún agente lo lee al trabajar; Diseñador y Publicidad usan su prompt fijo más las instrucciones |
| Worker antiguo `solvatek-website` | 2026-12-04 | sin uso conocido; no tocar sin orden |
