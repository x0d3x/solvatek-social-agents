# Proyecto y marca — Solvatek

Última actualización: 2026-12-04.

## Qué es Solvatek

Empresa de software a medida: ERP/CRM, apps móviles y plataformas web
(decisión de Carlos, regla A.1). Base en Concón; el alcance comercial es Chile
completo y el extranjero con trabajo remoto (fuente: `config/marca-solvatek.json`).

## Canales

| Canal | Dato | Fuente |
|---|---|---|
| Sitio web | https://www.solvatek.cl (ES en `/`, EN en `/en`) | Worker `solvatek-cl`, verificado 2026-12-04 |
| Correo | contacto@solvatek.cl | `config/marca-solvatek.json` |
| WhatsApp | +56 9 2065 6862 | `config/marca-solvatek.json` |
| Instagram | @solvatek.cl (id de cuenta 17841412362744216) | `config/marca-solvatek.json` |
| Facebook | Página «Solvatek.cl» (id 1258802303994228) | `config/marca-solvatek.json` |

La cuenta de Instagram quedó vinculada a la Página el 2026-12-03 («Conectada
a @solvatek.cl» en Cuentas vinculadas; fuente: `config/marca-solvatek.json`).

## Identidad visual y tono

- Diseño neo-brutalista: bordes gruesos de 3–4 px color tinta, sombras duras
  sin difuminar, stickers rotados, tipografía gigante (fuente:
  `DESIGN.md` de la carpeta del sitio, 2026-09-29).
- Paleta del sitio: naranjo #FF5C00 (principal), naranjo oscuro #D94800,
  tinta #171310, crema #FFF6E9, amarillo #FFC400.
- Paleta de las piezas de redes (la que exige el Publicador): #171310,
  #FF5C00, #FFFFFF (fuente: `worker/src/publicacion.js`, `PALETA_MARCA`).
- Tipografías del sitio: Anton (logo y titulares, siempre en mayúsculas) y
  Space Grotesk (texto).
- Tono: tuteo, español de Chile, directo y juvenil.
- Las piezas de redes llevan el titular escrito dentro de la imagen, en el
  estilo de lo ya publicado en @solvatek.cl (regla B.5).

## Estructura bilingüe del sitio

- Español en `/`, inglés en `/en` (y `/en/`). La ruta `/sv` redirige con 301
  a `https://www.solvatek.cl/` (fuente: código desplegado de `solvatek-cl`,
  leído el 2026-12-04).
- SIN selector visible de idioma: el inglés solo se alcanza por URL directa
  (regla A.3). Las etiquetas `hreflang` del `<head>` y del `sitemap.xml` sí
  existen (no son un selector visible).
- La versión inglesa se genera con `build/make_en.py` (regla A.3). Ese script
  NO está en este PC: ver `06-archivos-del-proyecto.md`.

## Personas

- Carlos: dueño del proyecto y de las decisiones; autoriza despliegues y ads.
- No hay otras personas registradas en las fuentes de este proyecto.
