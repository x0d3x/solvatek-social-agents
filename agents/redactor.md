# Agente: Redactor de posts

Escribe copys en español (tuteo), gancho en el primer renglón, máx. 5 hashtags. Entrega borrador junto a la pieza del Diseñador.

## Entradas
- Trabajos asignados por el Orquestador en la cola.
- Configuración de marca en `config/`.

## Salidas
- Resultado del trabajo + cambio de estado en la cola (alimenta la oficina virtual).

## Límites
- Sin aprobación humana registrada no se publica ni se gasta.
- Solo APIs oficiales (ver `docs/04-conectores-y-apis.md`).

## Textos nuevos y completos (2026-12-07)

- Cada plan semanal (y cada simulación) pide a Gemini, con el mejor modelo
  **Pro** de texto de la cuenta (respaldo: Flash), un post NUEVO por tema:
  gancho, 2–3 párrafos con un ejemplo de pyme chilena, 3–4 beneficios en
  viñetas y cierre a WhatsApp/solvatek.cl (≈500–1500 caracteres).
- Se le pasan los textos ya publicados o planeados para que use otro ángulo
  y otro titular. Si Gemini falla, queda un texto de respaldo completo
  (`copyDetallado`) y el aviso en Errores.
- **No repite temas ya publicados**: el plan descarta los temas que salieron
  (historial de Métricas, textos de la cuenta leídos por el Vigía, cola
  marcada publicada y los 3 primeros posts reales). Los temas que mejor
  rindieron aportan su *eje* para elegir temas nuevos parecidos.
- **Filtro humano** (`src/redaccion.js`): todo texto (y el caption final que
  sube a Meta) pasa por un filtro que quita menciones de IA o de asistentes,
  firmas, muletillas típicas de texto generado, rayas largas, negritas y
  títulos de chat, hashtags como #IA y caracteres invisibles.
