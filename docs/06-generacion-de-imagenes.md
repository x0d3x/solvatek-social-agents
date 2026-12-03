# Generación de imágenes — recomendación

Problema conocido (Solvatek, oct-2026): los generadores queman texto con
errores; varias piezas se descartaron por textos incorrectos.

## Flujo recomendado para el agente Diseñador

1. **La IA genera la imagen SIN texto crítico** (fondo, ilustración, foto).
2. **El texto se compone en plantilla** (HTML/canvas → PNG 1080×1350)
   con la paleta y tipografía de marca: cero errores ortográficos,
   siempre el mismo estilo.
3. Solo cuando el texto ES la pieza (un póster tipográfico), se usa un
   modelo fuerte en texto y se verifica la imagen antes de aprobar.

## Herramientas por uso (dic-2026)

| Uso | Recomendada | Por qué |
|---|---|---|
| Generar/editar por API, con referencias de marca | **Gemini — Nano Banana / Gemini Pro Image** | API oficial, edita por conversación, mantiene consistencia con imágenes de referencia, bueno en texto. Es la API que este proyecto ya usa para texto |
| Texto dentro de la imagen | **Ideogram** (API) | El más fuerte en tipografía legible; pensado para pósteres y gráficas sociales |
| Vectores, logos, kit de marca | **Recraft** (API) | SVG editable y estilos de marca consistentes |
| Piezas terminadas a mano, plantillas | **Canva** | Rápido para ajustes humanos; no es el motor del agente |
| Estética «hero» | Midjourney | La mejor estética, pero SIN API pública: no sirve como motor automático del agente |

**Decisión fase 1:** motor principal **Gemini Image** + plantillas con
texto compuesto; **Ideogram** como segundo motor para piezas tipográficas.

## Sin marcas de IA en lo publicado

Requisito de Carlos: las fotos y el contenido que se suba **no deben decir
que son contenido de IA** (ni visible ni como estética evidente).

- Sin marcas de agua visibles ni leyendas de «generado con IA».
- Composición final siempre en plantilla de marca: la pieza publicada es
  una gráfica de Solvatek, no «una imagen de IA».
- Límite técnico que no se puede prometer: los modelos de Gemini dejan
  SynthID/metadatos y las plataformas pueden etiquetar «Información de IA»
  al detectarlos. Mitigación: ilustración no fotorrealista, vectores o
  fotos reales en las piezas donde esa etiqueta sea inaceptable.
