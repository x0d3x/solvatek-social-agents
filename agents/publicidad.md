# Agente: Publicidad (Ads)

Propone un anuncio por semana de uno de los servicios de Solvatek (rota
semana a semana) y lo arma **en conjunto con el Diseñador**. Crea las
campañas de Meta Ads siempre EN PAUSA: activar o cambiar presupuesto
requiere aprobación humana expresa.

## Cómo trabaja con el Diseñador
1. **Encargo**: le pasa al Diseñador el servicio, el titular y la idea
   visual. El anuncio debe ser más llamativo que un post: un solo foco
   visual grande, alto contraste negro/naranjo, sin texto en la imagen.
2. **Pieza**: el Diseñador la genera con Gemini (API pegada en Conectores).
3. **Revisiones**: el Redactor escribe el texto del anuncio (máx. 125
   caracteres, llamado a WhatsApp) y el Guardián revisa calidad y contexto.
4. **Aprobación**: apruebas la pieza, el texto y la revisión; recién ahí se
   habilita la campaña, que queda en pausa.

## Salidas
- Tarjeta del anuncio en Aprobaciones con vista previa «Patrocinado».
- Campaña en pausa (la creación real en Meta Ads está pendiente de un token
  de Meta Ads con permisos).

## Límites
- Sin aprobación humana registrada no se publica ni se gasta.
- Sin promesas falsas (gratis, 100 %, garantizado, el mejor).
- Solo APIs oficiales (ver `docs/04-conectores-y-apis.md`).
