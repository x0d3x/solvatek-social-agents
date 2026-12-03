# Panel — Oficina virtual de agentes

Panel web del sistema: oficina virtual con los 13 agentes y su estado en
vivo, aprobaciones, cola de trabajos, analíticas (con el Analista de Ads
funcional) y salud de conectores.

**En línea:** https://solvatek-social-agents.cferrerbickell.workers.dev — lo sirve el mismo Worker como assets estáticos.

Local: `node ../worker/servidor-local.js` y abrir http://127.0.0.1:8787
(consume la misma API `/api/*` del Worker).

Las 3 piezas de `assets/` son borradores reales generados por plantilla
(paleta de marca, texto compuesto, sin marcas de IA) para los 3 temas de
la semana: web, gestión y SEO local.
