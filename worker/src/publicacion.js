// Publicador real: veredicto de calidad, ventana y topes de publicación,
// y envío a Instagram y Facebook vía la Graph API oficial de Meta.
// Viene de la versión que estaba en producción (2026-12-04).

import { filtroHumano, filtrarHashtags } from "./redaccion.js";

export const META = {
  version: "v21.0",
  igId: "17841412362744216",
  // @solvatek.cl
  pageId: "1258802303994228"
  // Página Solvatek.cl
};
export const LIMITES = {
  maxPorDia: 2,
  minMsEntrePosts: 4 * 3600 * 1e3,
  horaInicio: 9,
  horaFin: 21,
  // se publica mientras 9 <= hora < 21 (Santiago)
  zonaHoraria: "America/Santiago",
  maxGeneraciones: 3,
  pausaLimiteMs: 24 * 3600 * 1e3,
  subcodigoLimiteMeta: 2207042
};
export const PALETA_MARCA = ["#171310", "#FF5C00", "#FFFFFF"];
export const FRASES_PROHIBIDAS = [
  "garantizado",
  "garantizada",
  "garantizados",
  "garantizadas",
  "100% seguro",
  "100% seguros",
  "resultados asegurados",
  "sin ningun riesgo",
  "sin riesgo alguno",
  "primero en google asegurado",
  "ventas aseguradas"
];
export const MARCAS_GENERADO_PUB = [
  "generado con ia",
  "creado con ia",
  "hecho con ia",
  "imagen generada",
  "contenido generado por ia",
  "inteligencia artificial",
  "ia generativa",
  "chatgpt",
  "midjourney",
  "dall-e",
  "dall·e"
];
export const SERVICIOS_NO_OFRECIDOS = [
  "venta de computadores",
  "venta de notebooks",
  "venta de equipos",
  "arriendo de impresoras",
  "arriendo de equipos",
  "cableado estructurado",
  "telefonia ip",
  "soporte en terreno"
];
export const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export function partesFechaSantiago(fecha = new Date()) {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: LIMITES.zonaHoraria,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23"
  }).formatToParts(fecha);
  const v = {};
  for (const p of partes) v[p.type] = p.value;
  return { fechaISO: `${v.year}-${v.month}-${v.day}`, hora: Number(v.hour) };
}
export function registroVacio() {
  return { ultimaPublicacionISO: null, hoyFecha: null, hoyCantidad: 0, pausaLimiteHastaISO: null };
}
export function puedePublicarAhora(registro, ahora = new Date()) {
  const r = { ...registroVacio(), ...registro || {} };
  if (r.pausaLimiteHastaISO && ahora.getTime() < Date.parse(r.pausaLimiteHastaISO)) {
    return { ok: false, motivo: `pausa automática por límite de Meta hasta ${r.pausaLimiteHastaISO}` };
  }
  const { fechaISO, hora } = partesFechaSantiago(ahora);
  if (hora < LIMITES.horaInicio || hora >= LIMITES.horaFin) {
    return { ok: false, motivo: `fuera de la ventana de publicación (09:00–21:00 Santiago); ahora son las ${hora}:00` };
  }
  const cantidadHoy = r.hoyFecha === fechaISO ? r.hoyCantidad : 0;
  if (cantidadHoy >= LIMITES.maxPorDia) {
    return { ok: false, motivo: `tope diario alcanzado (${LIMITES.maxPorDia} posts hoy)` };
  }
  if (r.ultimaPublicacionISO) {
    const espera = LIMITES.minMsEntrePosts - (ahora.getTime() - Date.parse(r.ultimaPublicacionISO));
    if (espera > 0) {
      return { ok: false, motivo: `faltan ${Math.ceil(espera / 6e4)} min para el mínimo de 4 h entre posts` };
    }
  }
  return { ok: true };
}
export function registrarPublicacionEnRegistro(registro, ahora = new Date()) {
  const r = { ...registroVacio(), ...registro || {} };
  const { fechaISO } = partesFechaSantiago(ahora);
  if (r.hoyFecha !== fechaISO) {
    r.hoyFecha = fechaISO;
    r.hoyCantidad = 0;
  }
  r.hoyCantidad += 1;
  r.ultimaPublicacionISO = ahora.toISOString();
  return r;
}
export function registrarLimiteEnRegistro(registro, ahora = new Date()) {
  const r = { ...registroVacio(), ...registro || {} };
  r.pausaLimiteHastaISO = new Date(ahora.getTime() + LIMITES.pausaLimiteMs).toISOString();
  return r;
}
// El texto que sale a Instagram y Facebook pasa siempre por el filtro
// «humano» (sin menciones de IA, muletillas ni marcas de formato).
export function construirCaption(trabajo) {
  const copy = filtroHumano(trabajo.copy || trabajo.detalleCopy || "");
  const tags = filtrarHashtags(trabajo.hashtags || []).map((h) => "#" + h);
  return tags.length ? `${copy}

${tags.join(" ")}` : copy;
}
export function veredictoPublicador(pieza, { publicados = [] } = {}) {
  const motivos = [];
  const mal = (tipo, texto) => motivos.push({ tipo, texto });
  const titular = String(pieza.titular || "").trim();
  const copy = String(pieza.copy || "").trim();
  const hashtags = pieza.hashtags || [];
  if (!titular) mal("texto", "la pieza no tiene titular");
  else if (titular.length > 90) mal("texto", `titular demasiado largo (${titular.length} caracteres; máx. 90)`);
  if (!copy) mal("texto", "la pieza no tiene texto (copy)");
  else {
    if (copy.length < 40) mal("texto", `copy demasiado corto (${copy.length} caracteres; mín. 40): no explica el beneficio`);
    if (copy.length > 2200) mal("texto", `copy demasiado largo (${copy.length} caracteres; máx. 2200 de Instagram)`);
    const gancho = copy.split(/[.!?\n]/)[0].trim();
    if (gancho.length < 10 || gancho.length > 130) mal("texto", "el primer renglón no funciona como gancho (debe ser una frase breve y llamativa)");
  }
  if (!Array.isArray(hashtags) || hashtags.length < 3 || hashtags.length > 5) {
    mal("texto", `debe llevar entre 3 y 5 hashtags (lleva ${Array.isArray(hashtags) ? hashtags.length : 0})`);
  } else {
    const vistos = new Set();
    for (const h of hashtags) {
      const t = String(h).replace(/^#/, "").trim();
      if (!t || /\s/.test(t)) mal("texto", `hashtag inválido: «${h}»`);
      if (vistos.has(t.toLowerCase())) mal("texto", `hashtag repetido: #${t}`);
      vistos.add(t.toLowerCase());
    }
  }
  if (!pieza.imagenUrl) mal("imagen", "la pieza no tiene imagen");
  if (!pieza.textoEnImagen || norm(pieza.textoEnImagen) !== norm(titular)) {
    mal("imagen", "la imagen no lleva el titular como texto dentro de la pieza (o no coincide con el titular)");
  }
  const paleta = (pieza.paleta || []).map((c) => String(c).toUpperCase());
  for (const color of ["#FF5C00", "#171310"]) {
    if (!paleta.includes(color)) mal("imagen", `la pieza no declara el color de marca ${color} en su paleta`);
  }
  const todo = norm(`${titular} ${copy} ${(hashtags || []).join(" ")}`);
  for (const f of FRASES_PROHIBIDAS) if (todo.includes(norm(f))) mal("reglas", `promesa o afirmación prohibida por el Guardián: «${f}»`);
  for (const f of MARCAS_GENERADO_PUB) if (todo.includes(norm(f))) mal("reglas", `el texto menciona contenido generado («${f}»): lo publicado no debe decirlo`);
  for (const f of SERVICIOS_NO_OFRECIDOS) if (todo.includes(norm(f))) mal("reglas", `el texto ofrece un servicio que Solvatek no presta: «${f}»`);
  if (pieza.hash && publicados.includes(pieza.hash)) {
    mal("duplicado", "este contenido ya fue publicado (anti-duplicados por hash)");
  }
  return {
    aprobado: motivos.length === 0,
    motivos,
    regenerable: motivos.some((m) => m.tipo === "imagen")
  };
}
export function decidirTrasVeredicto(trabajo, veredicto) {
  if (veredicto.aprobado) return "publicar";
  if (!veredicto.regenerable) return "bloquear";
  if ((trabajo.generaciones || 0) >= LIMITES.maxGeneraciones) return "bloquear";
  return "regenerar";
}
// Formatos de las piezas: post y anuncio 4:5 (1080x1350), historia 9:16 (1080x1920).
export const FORMATOS_PIEZA = {
  post: "Instagram feed post, vertical 4:5 portrait format (1080x1350)",
  anuncio: "paid Instagram and Facebook ad, vertical 4:5 portrait format (1080x1350), more striking than a regular post, designed to stop the scroll",
  historia: "Instagram story, full-screen vertical 9:16 format (1080x1920); keep the top 250 px and bottom 300 px free of text (safe zones for the app interface)",
};
// Prompt del Diseñador para posts y anuncios, escrito para los modelos Pro
// de imagen de Gemini (Gemini 3 Pro Image y sucesores): describe la pieza
// como un brief de director de arte (formato, estilo de marca, escena,
// jerarquía tipográfica, composición, acabado y lo que NO debe aparecer).
// Mantiene el mismo estilo de solvatek.cl que ya se usa; las historias
// siguen con promptPiezaMarca tal cual.
export function promptPiezaPro({ titular, tema, eje, escena, formato = "post" }) {
  const esAnuncio = formato === "anuncio";
  return [
    `Create a finished, publish-ready ${FORMATOS_PIEZA[formato] || FORMATOS_PIEZA.post} for Solvatek, a Chilean software studio that builds custom websites, online stores, management systems (ERP/CRM) and mobile apps for small and medium businesses. The audience is Chilean small-business owners scrolling Instagram on their phone.`,
    "BRAND STYLE (keep it exactly like solvatek.cl and the previous Solvatek posts): bold flat-design poster, deep black background #171310, vivid orange #FF5C00 geometric shapes and accents, white #FFFFFF text, clean white space, high contrast, professional advertising design. Strictly limited palette: black, orange and white (small neutral greys allowed only inside the illustration).",
    `MAIN VISUAL: ${escena ? escena : `one clear, simple scene about ${tema || "a small business growing with custom software"}`}${eje ? `, communicating the idea of «${eje}»` : ""}. ${esAnuncio ? "Clean modern 3D-style illustration" : "Simple, modern flat illustration"} with clean geometric forms, related to web development, software, phones, dashboards and real Chilean small businesses (shops, workshops, clinics, stores). ${esAnuncio ? "One single huge focal object that dominates the frame and stops the scroll." : "One clear focal point; the illustration supports the headline, it does not compete with it."}`,
    `TYPOGRAPHY (the most important part, render it perfectly): the text is in Spanish and must be spelled EXACTLY as written, character by character, including accents (á é í ó ú ñ) and Spanish punctuation (¿ ¡). Large headline reading "${titular}" in a very large, heavy, bold white sans-serif, left-aligned, maximum 3–4 lines, tight leading, placed in the upper half with plenty of margin.` +
      (eje ? ` Below the headline, a short orange label reading "${eje}" in a smaller bold sans-serif, inside or next to a thin orange rectangle.` : "") +
      ' At the bottom, a small white line reading "solvatek.cl". Those are the ONLY words in the image.',
    `COMPOSITION: clear visual hierarchy (headline → illustration → solvatek.cl), aligned to a simple grid, keep at least 6% safe margin on every edge so nothing is cut off, text never overlaps the illustration, readable at phone size.`,
    "FINISH: crisp, sharp, high-resolution, professional advertising quality, consistent flat lighting, no noise, no artifacts.",
    "DO NOT INCLUDE: any other words, letters, fake UI text, lorem ipsum, numbers, prices or percentages; misspelled or invented words; watermarks, signatures or labels; logos of other brands or social networks; photorealistic people or faces; gradients in pastel colors; colors outside the brand palette; a cluttered or busy layout.",
  ].join("\n\n");
}

// Prompt de imagen con la marca: la pieza lleva texto descriptivo dentro
// (titular, una bajada corta y el sitio), la paleta de solvatek.cl
// (negro #171310, naranjo #FF5C00, blanco) y el rubro de Solvatek.
export function promptPiezaMarca({ titular, tema, eje, escena, formato = "post" }) {
  return [
    `Design for Solvatek, a Chilean company that builds custom websites, management systems (ERP/CRM) and apps for small businesses. Format: ${FORMATOS_PIEZA[formato] || FORMATOS_PIEZA.post}.`,
    "Brand style matching solvatek.cl: bold flat-design poster, deep black background #171310, vivid orange #FF5C00 geometric shapes and accents, white text, clean white space, high contrast, professional advertising design.",
    `Main visual: one simple, modern illustration ${escena ? "showing " + escena : `about ${tema || "a small business growing with custom software"}`}${eje ? ` (theme: ${eje})` : ""}, related to web development, software and technology for businesses.`,
    `Text rendered inside the image, in Spanish, spelled exactly as written and perfectly legible: a large bold white sans-serif headline reading "${titular}"` +
      (eje ? `; below it a smaller orange line reading "${eje}"` : "") + '; and at the bottom a small white line reading "solvatek.cl".',
    "No other text, no misspelled or invented words, no watermark, no logos of other brands."
  ].join(" ");
}
export function errorMeta(datos, paso) {
  const e = datos && datos.error || {};
  const err = new Error(`Meta rechazó ${paso}: ${e.message || "error desconocido"}`);
  err.esLimite = e.error_subcode === LIMITES.subcodigoLimiteMeta || e.code === 32 || e.code === 613;
  err.subcodigo = e.error_subcode || null;
  err.codigo = e.code || null;
  return err;
}
export async function postGraph(fetchFn, ruta, params, token) {
  const body = new URLSearchParams({ ...params, access_token: token });
  const r = await fetchFn(`https://graph.facebook.com/${META.version}/${ruta}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(3e4)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw errorMeta(d, ruta);
  return d;
}
export async function getGraph(fetchFn, ruta, token) {
  const r = await fetchFn(`https://graph.facebook.com/${META.version}/${ruta}?access_token=${encodeURIComponent(token)}`, {
    signal: AbortSignal.timeout(3e4)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw errorMeta(d, ruta);
  return d;
}
export async function publicarEnMeta(pieza, { token, fetchFn, esperaMs = 3e3 }) {
  const caption = pieza.caption || "";
  const urls = pieza.imagenes && pieza.imagenes.length ? pieza.imagenes : [pieza.imagenUrl];
  if (!urls[0]) throw new Error("la pieza no tiene imagen para publicar");
  const dormir = (ms) => ms > 0 ? new Promise((res) => setTimeout(res, ms)) : Promise.resolve();
  let creationId;
  if (urls.length > 1) {
    const hijos = [];
    for (const u of urls) {
      const h = await postGraph(fetchFn, `${META.igId}/media`, { image_url: u, is_carousel_item: "true" }, token);
      hijos.push(h.id);
    }
    const padre = await postGraph(fetchFn, `${META.igId}/media`, { media_type: "CAROUSEL", children: hijos.join(","), caption }, token);
    creationId = padre.id;
  } else {
    const c = await postGraph(fetchFn, `${META.igId}/media`, { image_url: urls[0], caption }, token);
    creationId = c.id;
  }
  let mediaId = null;
  let ultimoError = null;
  for (let intento = 0; intento < 4 && !mediaId; intento++) {
    try {
      const pub = await postGraph(fetchFn, `${META.igId}/media_publish`, { creation_id: creationId }, token);
      mediaId = pub.id;
    } catch (e) {
      ultimoError = e;
      if (e.esLimite) throw e;
      await dormir(esperaMs);
    }
  }
  if (!mediaId) throw ultimoError || new Error("Instagram no confirmó la publicación");
  let igLink = "https://www.instagram.com/solvatek.cl/";
  try {
    const datos = await getGraph(fetchFn, `${mediaId}?fields=permalink`, token);
    if (datos.permalink) igLink = datos.permalink;
  } catch {
  }
  let fbId = null, fbLink = null;
  if (urls.length > 1) {
    const adjuntos = [];
    for (const u of urls) {
      const f = await postGraph(fetchFn, `${META.pageId}/photos`, { url: u, published: "false" }, token);
      adjuntos.push({ media_fbid: f.id });
    }
    const post = await postGraph(fetchFn, `${META.pageId}/feed`, { message: caption, attached_media: JSON.stringify(adjuntos) }, token);
    fbId = post.id;
  } else {
    const f = await postGraph(fetchFn, `${META.pageId}/photos`, { url: urls[0], caption }, token);
    fbId = f.post_id || f.id;
  }
  fbLink = `https://www.facebook.com/${fbId}`;
  return { instagram: { id: mediaId, link: igLink }, facebook: { id: fbId, link: fbLink } };
}
// Historia de Instagram: contenedor con media_type=STORIES y publicación.
// Las historias no llevan texto aparte (todo va dentro de la imagen).
export async function publicarHistoriaEnMeta({ imagenUrl }, { token, fetchFn, esperaMs = 3e3 }) {
  if (!imagenUrl) throw new Error("la historia no tiene imagen para publicar");
  const c = await postGraph(fetchFn, `${META.igId}/media`, { image_url: imagenUrl, media_type: "STORIES" }, token);
  const dormir = (ms) => ms > 0 ? new Promise((res) => setTimeout(res, ms)) : Promise.resolve();
  let ultimoError = null;
  for (let intento = 0; intento < 4; intento++) {
    try {
      const pub = await postGraph(fetchFn, `${META.igId}/media_publish`, { creation_id: c.id }, token);
      return { id: pub.id, link: "https://www.instagram.com/stories/solvatek.cl/" };
    } catch (e) {
      ultimoError = e;
      if (e.esLimite) throw e;
      await dormir(esperaMs);
    }
  }
  throw ultimoError || new Error("Instagram no confirmó la historia");
}
export async function procesarColaPublicacion(ctx) {
  const { estado: estado2, ahora = new Date() } = ctx;
  const resumen = { publicados: 0, bloqueados: 0, enEspera: 0, regenerados: 0 };
  const pendientes = estado2.trabajos.filter(
    (t) => t.tipo === "publicacion" && ["en_cola", "aprobado"].includes(t.estado)
  );
  for (const t of pendientes) {
    if (!t.imagenUrl && t.imagen) {
      t.imagenUrl = ctx.baseUrl.replace(/\/$/, "") + "/" + String(t.imagen).replace(/^\//, "");
      if (!t.textoEnImagen) t.textoEnImagen = t.titular;
      if (!t.paleta) t.paleta = [...PALETA_MARCA];
    }
    let seguir = true;
    while (seguir) {
      seguir = false;
      const pieza = {
        titular: t.titular,
        copy: t.copy,
        hashtags: t.hashtags,
        imagenUrl: t.imagenUrl,
        textoEnImagen: t.textoEnImagen,
        paleta: t.paleta,
        hash: t.hash
      };
      const v = veredictoPublicador(pieza, { publicados: estado2.publicados });
      const accion = decidirTrasVeredicto(t, v);
      if (accion === "bloquear") {
        t.estado = "bloqueado";
        t.motivoBloqueo = v.motivos.map((m) => m.texto).join("; ");
        ctx.registrarError("Publicador", `Trabajo «${t.tema || t.id}» bloqueado: ${t.motivoBloqueo}`);
        resumen.bloqueados++;
      } else if (accion === "regenerar") {
        const gen = ctx.generarImagen ? await ctx.generarImagen(t) : null;
        t.generaciones = (t.generaciones || 0) + 1;
        resumen.regenerados++;
        if (!gen) {
          t.estado = "bloqueado";
          t.motivoBloqueo = "el veredicto pidió regenerar la imagen y ningún motor pudo generarla";
          ctx.registrarError("Publicador", `Trabajo «${t.tema || t.id}» bloqueado: ${t.motivoBloqueo}`);
          resumen.bloqueados++;
        } else {
          t.imagenUrl = gen.imagenUrl;
          t.textoEnImagen = gen.textoEnImagen;
          t.paleta = gen.paleta;
          seguir = true;
        }
      } else {
        const puerta = puedePublicarAhora(ctx.registro, ahora);
        if (!puerta.ok) {
          t.estado = "aprobado";
          t.esperaIntervalo = puerta.motivo;
          resumen.enEspera++;
          break;
        }
        try {
          const urls = t.formato === "carrusel" && t.imagenes && t.imagenes.length > 1 ? t.imagenes : null;
          const r = await publicarEnMeta(
            { imagenUrl: t.imagenUrl, imagenes: urls, caption: construirCaption(t) },
            { token: ctx.token, fetchFn: ctx.fetchFn }
          );
          t.estado = "publicado";
          t.publicacionId = r.instagram.id;
          t.link = r.instagram.link;
          t.publicacionFacebookId = r.facebook.id;
          t.linkFacebook = r.facebook.link;
          t.publicadoEn = ahora.toISOString();
          delete t.esperaIntervalo;
          estado2.publicados.push(t.hash);
          ctx.registro = registrarPublicacionEnRegistro(ctx.registro, ahora);
          resumen.publicados++;
        } catch (e) {
          if (e.esLimite) {
            ctx.registro = registrarLimiteEnRegistro(ctx.registro, ahora);
            ctx.registrarError("Publicador", `Meta devolvió error de límite (subcódigo ${e.subcodigo || LIMITES.subcodigoLimiteMeta}): pausa automática de 24 h`);
            t.estado = "aprobado";
            t.esperaIntervalo = "pausa automática de 24 h por límite de Meta";
            resumen.enEspera++;
          } else {
            ctx.registrarError("Publicador", `No se pudo publicar «${t.tema || t.id}»: ${e.message}`);
            t.estado = "aprobado";
            resumen.enEspera++;
          }
        }
      }
    }
  }
  return resumen;
}
