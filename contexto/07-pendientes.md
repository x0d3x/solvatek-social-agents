# Pendientes

Última actualización: 2026-12-04 23:05 UTC.

## Decisiones de Carlos que el sistema desplegado no cumple (DISCREPANCIAS)

| # | Tema | Detalle | Estado |
|---|---|---|---|
| D1 | Publicación orgánica | Regla B.1: automática sin aprobación. La versión `7b2db732` publica solo posts aprobados en el panel. | Decisión pendiente de Carlos: mantener la aprobación o volver a lo automático (cambio de código + despliegue) |
| D2 | Roster | Regla: 21 agentes, con Correo y WhatsApp deshabilitados. Desplegado: 17. Faltan Casos de éxito, Correo y WhatsApp (Licitaciones salió por pedido de Carlos, PR #15). | Decisión pendiente de Carlos |
| D3 | Qué código manda | Regla C.2: manda `4f9501e8` y no desplegar el checkout encima sin coordinar. Se desplegó la fusión `7b2db732` el 2026-12-04 22:40 UTC con aprobación de Carlos en la sesión. | Confirmar con Carlos que `main` (fusión) pasa a ser la versión que manda, y actualizar la regla C.2 |
| D4 | Google Calendar | Excluido (regla B.10), pero el conector «Google Calendar» sigue visible y citado en el código. | Quitarlo del código si Carlos lo confirma |
| D5 | Errores en el menú | La regla C.5 lo da como problema sin decidir; la versión `7b2db732` ya tiene la pestaña «Errores» propia en el menú. | Confirmar con Carlos y cerrar |
| D6 | Textos de agentes | Algunos «qué aplica» del panel no reflejan el comportamiento nuevo (p. ej. Interacción). | Pendiente |
| D7 | Menciones prohibidas | `docs/04-conectores-y-apis.md` dice «Conectado en Muse» (choca con la regla A.4). | Corregir ese documento |
| D8 | Errores antiguos | Los errores de la versión anterior están en la clave KV `errores` y no se ven en la pestaña Errores (D1). | Decidir si se migran o se descartan |

## Pendientes operativos

| Pendiente | Desde | Estado |
|---|---|---|
| Confirmar si la facturación de Gemini quedó activa o a medias | 2026-12-04 | sin verificar |
| Verificar la primera publicación real (desde las 09:00 del 2026-12-04) | 2026-12-04 | HECHO parcial: 2 posts reales (12:00:53 y 16:00:55 UTC), ambos del tema «Páginas web que venden» (tema repetido el mismo día: revisar anti-duplicados); falta verificarlos a la vista en Instagram |
| Confirmar las cuentas del radar de competencia (defontana, buk, chipax, kibernum, sonda.latam) | 2026-12-04 | por confirmar con Carlos |
| Método de pago de la cuenta publicitaria «Solvatek.cl» | 2026-12-04 | lo agrega Carlos cuando decida publicar ads |
| Revalidar el token de Meta Ads | 2026-12-04 | hacia 2027-02-02 (~60 días) |
| Renovar el acceso a datos de Meta | 2026-12-04 | hacia marzo de 2027 |
| Cambiar la clave del panel (débil) | registrado al 2026-12-04 | sin cambiar |
| Botón propio de Errores en el menú del panel | registrado al 2026-12-04 | ver D5 |
| Credencial de Google Calendar a medias | registrado al 2026-12-04 | excluida; solo se retoma si Carlos lo pide |
| Permiso de Meta para responder comentarios | 2026-12-04 | Interacción recibe «(#100) Missing Permission»: el token necesita el permiso de gestionar comentarios |
| FLUX en producción | 2026-12-04 | verificar que genere piezas; la versión anterior registró «ningún motor pudo generarla» |
| Secretos `GEMINI_API_KEY` y `META_PAGE_TOKEN` sin uso en `7b2db732` | 2026-12-04 | decidir con Carlos si se borran |
| Claves KV desconocidas `img:prueba`, `img:prueba:mime`, `trabajo_prueba` | 2026-12-04 | no borrar sin preguntar |
| Código fuente del sitio y `build/make_en.py` fuera de GitHub | 2026-12-04 | solo existe la versión desplegada; la copia del Escritorio es de 2026-09-29 |
| Descripción antigua del sistema con 13 agentes | 2026-12-04 | no se encontró en este PC ni en el repo |
| Desplegar la pausa por agente, la pestaña Agentes (PR #19 y #20), el prompt editable y la pestaña Log (PR #22) y dejar Publicidad en pausa | 2026-12-04 | código en `main`; despliegue pendiente del «sí» de Carlos |
| Que los agentes usen el prompt editado | 2026-12-04 | el prompt se guarda (KV `prompt:<id>`) pero hoy ningún agente lo lee al trabajar; Diseñador y Publicidad usan su prompt fijo más las instrucciones |
| Retención de imágenes (pedido de Carlos): mantener en el servidor las imágenes que se publicarán, borrarlas cada 3 días y antes guardarlas en un zip para no llenar la base | 2026-12-04 | por decidir dónde va el zip (R2 aún no está activo en la cuenta). Nota: JPEG/PNG ya vienen comprimidos y el zip casi no les reduce el peso. Hoy: KV `imagen:<id>` con 30 días y borrado al publicar |
| Worker antiguo `solvatek-website` | 2026-12-04 | sin uso conocido; no tocar sin orden |
