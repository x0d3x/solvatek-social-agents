# Reglas de trabajo — Proyecto Solvatek

Última actualización: 2026-12-05. Fuente: decisiones de Carlos registradas el
2026-12-04 y reglas acumuladas en el historial de trabajo del repositorio.

**Si una regla está en este archivo, se cumple siempre.** Donde el sistema
desplegado al 2026-12-04 no cumple una regla, se indica con «DISCREPANCIA» y queda
registrado en `07-pendientes.md`; la regla no se modifica por eso.

## A. Negocio y marca (decisiones de Carlos)

1. Solvatek es una empresa de software a medida: ERP/CRM, apps móviles y
   plataformas web. Sitio: www.solvatek.cl. Contacto: contacto@solvatek.cl.
   WhatsApp de contacto: +56 9 2065 6862. Instagram: @solvatek.cl. Facebook:
   página «Solvatek.cl».
2. Identidad visual: diseño neo-brutalista, color principal naranjo #FF5C00.
   Comunicación en tuteo, español de Chile.
3. El sitio es bilingüe pero SIN selector visible de idioma: el español vive
   en `/` y el inglés en `/en` (se genera con `build/make_en.py`); el inglés
   solo se alcanza por URL directa. No agregar selector ni enlaces visibles
   entre idiomas.
4. Nada de lo que se publique o aplique (posts, código, commits, documentos)
   debe decir ni mostrar que es contenido generado por IA, ni mencionar a
   Muse, Spark, Wonder ni a ningún asistente.
5. Imágenes: el motor principal es la API de Gemini (pegada en Conectores);
   FLUX de Cloudflare queda solo de respaldo (pedido de Carlos, 2026-12-05).

## B. Sistema de agentes (decisiones de Carlos, 2026-12-04)

1. La publicación ORGÁNICA en Instagram y Facebook es AUTOMÁTICA: no requiere
   aprobación. Lo ÚNICO que requiere aprobación expresa de Carlos son los ADS
   (publicidad pagada).
   - ESTADO (2026-12-05): cumplida en `main` (PR #26): lo orgánico pasa solo
     al Publicador y solo el anuncio espera aprobación. Rige en producción
     desde el próximo despliegue (la versión desplegada aún pide aprobación).
2. Los intervalos se respetan SIEMPRE: máximo 2 posts al día, mínimo 4 horas
   entre posts, ventana de publicación 09:00–21:00. Si Meta devuelve un error
   de límite, el sistema se pausa solo por 24 horas.
3. El Publicador es el inspector final: publica solo si la pieza pasa TODAS
   las verificaciones (Guardián, texto coherente y llamativo, imagen con texto
   y explicativa, misma paleta de marca, anti-duplicados, intervalos, token
   válido, Instagram conectado) y emite su veredicto. Si retiene una pieza, la
   tarea se rehace con un máximo de 3 generaciones de imagen; si la tercera no
   pasa, la pieza queda BLOQUEADA con el motivo registrado en Errores. No
   excederse creando imágenes.
4. Temas del contenido: programación e informática; cómo ganar dinero hoy con
   la tecnología; cómo la tecnología mejora a las empresas; los problemas de
   las empresas no actualizadas. El Redactor debe ser muy imaginativo, claro y
   muy llamativo, SIN promesas falsas.
5. Las imágenes llevan texto dentro de la imagen, en el estilo de lo ya
   publicado en @solvatek.cl.
6. Captación de clientes: negocios de todo Concón y todo Santiago, por tandas
   rotativas semanales; negocios con web desactualizada, sin web, o
   candidatos a software de gestión. A cada prospecto se le registra qué se le
   ofrece (web nueva / mejorar su web / software de gestión), el beneficio y
   sus contactos (teléfono; correo SOLO si su web lo publica). Mini-CRM con
   estados y aviso de seguimiento a los 3–4 días.
7. Crecimiento en Instagram: la API oficial NO permite seguir cuentas; los
   Instagram encontrados quedan en una LISTA PARA SEGUIR MANUALMENTE (tandas de
   10, techo 50/día y 10/hora). Prohibido el unfollow sistemático: la lista de
   seguidos es cartera de clientes.
8. Los agentes Correo y WhatsApp existen pero están DESHABILITADOS: no leen ni
   envían nada. Solo se activan por orden expresa de Carlos.
   - ESTADO (2026-12-05): cumplida en `main` (PR #26): Correo y WhatsApp
     están de vuelta como «deshabilitado» (20 agentes con Casos de éxito;
     Licitaciones salió por pedido de Carlos). Rige desde el próximo despliegue.
9. La Interacción responde comentarios automáticamente, sin entregar cifras, y
   deriva a WhatsApp cuando corresponde.
10. Google Calendar quedó EXCLUIDO del sistema por decisión expresa de Carlos:
    no forma parte de las mejoras ni debe conectarse sin una orden nueva.
    - ESTADO (2026-12-05): cumplida en `main` (PR #26): el conector y las
      menciones a Google Calendar se quitaron del código y de los documentos.

## C. Técnicas y de despliegue

1. Cloudflare: cuenta PERSONAL de Carlos (no la de equipo). Todo despliegue se
   hace solo a pedido expreso y declarando la cuenta.
2. HAY DOS COPIAS del código de los agentes: el repo principal (del que salió
   el despliegue vigente del 2026-12-04, versión del Worker 4f9501e8) y el
   checkout de este PC. La versión que MANDA es la del repo principal
   desplegada el 2026-12-04. NUNCA despliegues el checkout de este PC encima
   sin coordinar primero con Carlos cuál código manda: hacerlo pisa todo el
   trabajo (ya pasó una vez y se perdieron secretos del Worker en el proceso).
   - ESTADO al 2026-12-04 23:05 UTC: la versión 4f9501e8 ya NO es la vigente.
     A las 22:40 UTC se desplegó la versión `7b2db732`, que es la FUSIÓN de esa
     copia con el repo `x0d3x/solvatek-social-agents` (PR #17), con
     aprobación de Carlos en la sesión. Sus secretos siguen intactos
     (verificado el 2026-12-04). La fusión cambió dos reglas (B.1 y B.8): ver
     `07-pendientes.md`. El código fuente de 4f9501e8 solo existía dentro del
     bundle desplegado; no hay otro repo con él en este PC.
   - ESTADO al 2026-12-05: el código que MANDA es `main` de
     `x0d3x/solvatek-social-agents`; desde la fusión todos los despliegues
     salen de `main` con el «sí» de Carlos (6a61a5b0, cd5d32b7). Sigue
     vigente: no desplegar sin su «sí».
3. Los Workers del proyecto «Clips Ultravirales» NO se tocan jamás, por ningún
   motivo.
4. El formulario de contacto de solvatek.cl sigue enviando el correo por
   Brevo como siempre (con honeypot, rate limit 5/10 min y validación en
   servidor); además reenvía una COPIA al Worker de agentes para la pestaña
   «Clientes que quieren contactarte». No romper el flujo de Brevo.
5. El panel de agentes tiene login (usuario kaez); la clave vive SOLO como
   secreto `CLAVE_PANEL` del Worker. La sección «Errores y bloqueos» vive al
   fondo de la pestaña Analíticas; en el teléfono cuesta llegar (queda
   registrado como problema conocido de usabilidad, con propuesta de botón
   propio en el menú aún sin decidir).
   - ESTADO al 2026-12-04: en la versión `7b2db732` Errores ya es una pestaña
     propia del menú («Errores»). Cerrado el 2026-12-05.
6. Flujo de cambios del repo de agentes (historial de trabajo): rama → PR →
   merge con merge commit; los PR y merges de este trabajo están autorizados
   por Carlos; cada despliegue requiere su «sí» explícito.
7. Todas las APIs y tokens de los conectores se pegan en Conectores del panel
   (KV `CONTROL`, claves `clave:<conector>`), no como secretos del Worker. Los
   secretos del Worker son solo los del login y el del formulario.

## D. Secretos

NUNCA escribir en los .md: contraseñas, tokens de Meta, claves API (Gemini,
Google Maps, Brevo), secretos de Worker ni ningún valor de credencial. Si una
credencial es relevante, anotar solo QUÉ es, DÓNDE vive (secreto del Worker,
KV del panel, Secure Vault) y su estado (válido, caducidad, cuándo
revalidar), jamás su valor. Esto incluye el token de Página de Meta: un solo
token sirve para Facebook e Instagram, caducidad «nunca», acceso a datos por
renovar hacia marzo de 2027; y el token de Meta Ads, por revalidar en ~60 días
desde el 2026-12-04.
