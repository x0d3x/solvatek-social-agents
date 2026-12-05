# Conectores y APIs

Principio: **solo APIs oficiales**. Nada de scraping ni automatización
de navegador sobre las redes (riesgo de bloqueo de cuenta).

| Conector | API | Uso | Estado |
|---|---|---|---|
| Instagram | Meta Graph API (cuenta profesional vinculada a Página) | Publicar imágenes/carruseles, leer insights | Conectado (token de la Página en Conectores) |
| Facebook | Meta Graph API (Páginas) | Publicar, leer insights | Conectado (token de la Página en Conectores) |
| Publicidad | Meta Marketing API | Leer gasto/resultados; crear campañas EN PAUSA | Token en Conectores, sin prueba real contra Ads |
| Gmail | Gmail API | Avisos e informe semanal; leads SOLO si se define una etiqueta | Por conectar |
| Gemini | Gemini API (Google AI Studio) | Motor PRINCIPAL de imágenes (Diseñador, Carruseles, piezas de anuncio) y textos (Redactor); FLUX de Cloudflare queda solo de respaldo | La API se pega en Conectores |
| Google Maps | Places API (New) | Crecimiento busca negocios por rubro y zona; el Prospector revisa si tienen web y en qué estado | Por conectar (la API se pega en Conectores) |

Google Calendar quedó **excluido** del sistema por decisión de Carlos
(regla B.10): no se conecta sin una orden nueva.

## Límites oficiales que el diseño respeta

- Instagram/Facebook: publicar e insights SÍ; **seguir/dejar de seguir NO**
  y **no hay búsqueda abierta de negocios**: Crecimiento solo mira perfiles
  públicos ahí; su fuente automática es Google Maps.
- Los tokens vencen: el panel muestra salud por conector
  (conectado / por vencer / caído) y avisa antes del vencimiento.
- Todas las APIs y tokens se pegan desde Conectores en el panel (se guardan
  en KV y nunca se devuelven). Ninguna API va como secreto del Worker ni en
  el repo; los únicos secretos son el usuario y la clave del panel.

## Google Maps (Places API)

- Se crea en Google Cloud Console con la **Places API (New)** activada; se
  pega en Conectores y nunca se devuelve al panel.
- «Verificar APIs» hace una búsqueda real mínima (solo ids, nivel sin costo)
  para confirmar que la API sirve.
- La búsqueda real (Text Search con nombre, dirección, teléfono y sitio web)
  sí tiene costo por petición según la tabla de precios de Google.

## Gemini

- Texto: modelos Gemini vía `generativelanguage.googleapis.com`.
- Imagen: modelos Gemini de imagen (p. ej. `gemini-2.5-flash-image`), elegidos
  de la lista de modelos de la cuenta. Es el motor PRINCIPAL del Diseñador;
  si Gemini falla o no hay API, se usa FLUX.1 schnell de Cloudflare como respaldo.
- La API se crea en Google AI Studio y se pega en Conectores como el resto;
  no se versiona ni va como secreto del Worker.
- «Verificar APIs» lista los modelos disponibles (gratis) para confirmar que
  la API sirve y si la cuenta tiene modelos de imagen.

## Regla de infraestructura (Carlos, 2026-12-03)

- **Los Workers de Clips Ultravirales NO se tocan** (ni su panel, ni su
  Cerebro, ni sus secretos). Todo recurso de este sistema es **nuevo** y
  propio: Worker `solvatek-social-agents`, su D1 y sus secretos.
- El proyecto de Sebastián se usa solo como referencia de lectura.
