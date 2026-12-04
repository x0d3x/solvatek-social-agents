// Lógica pura del sistema: agentes, cola de trabajos, aprobaciones,
// anti-duplicados y analítica de Ads. Sin dependencias: corre igual en
// Cloudflare Workers, en Node (servidor local) y en los tests.

export const AGENTES = [
  { id: "orquestador", nombre: "Orquestador", zona: "Central", rol: "Planifica la semana, reparte tareas y pide aprobación",
    resumen: "El cerebro del sistema: arma el plan semanal de contenido, crea los trabajos en la cola, los reparte entre los agentes y junta los borradores para pedir tu aprobación. No produce contenido ni publica.",
    aplica: "Aplica el plan de 3 posts por semana (uno por servicio) y la cadena Diseñador → Redactor → SEO → Guardián por cada tema, más las tareas semanales de Crecimiento, Prospector, Métricas y Analista de Ads." },
  { id: "disenador", nombre: "Diseñador", zona: "Diseño", rol: "Genera las piezas de imagen con la identidad de marca",
    resumen: "Crea las piezas de imagen de cada post siguiendo la identidad de Solvatek: paleta negro/naranjo/blanco, formatos 1080×1350 y 1080×1080, sin video ni narrador.",
    aplica: "Genera una ilustración por tema y la compone en la plantilla de marca con titular, logo y pie con WhatsApp y sitio web. La pieza final no dice ni muestra que es contenido generado." },
  { id: "redactor", nombre: "Redactor", zona: "Contenido", rol: "Copys, títulos y hashtags",
    resumen: "Escribe el texto de cada post en español con tuteo: gancho en el primer renglón, beneficio concreto para la pyme y llamado a escribir por WhatsApp.",
    aplica: "Entrega el copy junto a la pieza del Diseñador, con máximo 5 hashtags relevantes y sin repetir textos entre posts (anti-duplicados)." },
  { id: "seo", nombre: "SEO", zona: "Contenido", rol: "Keywords y descubribilidad",
    resumen: "Define la keyword objetivo de cada servicio (desarrollo web, sistemas de gestión, posicionamiento) con alcance Chile y el extranjero, y optimiza bio, nombre y títulos del perfil.",
    aplica: "Revisa cada borrador contra su keyword antes de que pase a aprobación: que el texto responda lo que los clientes buscan en Google e Instagram." },
  { id: "publicador", nombre: "Publicador", zona: "Publicación", rol: "Cola y publicación vía API oficial de Meta",
    resumen: "Publica en Instagram @solvatek.cl solo los trabajos que tú aprobaste, vía la API oficial de Meta, en su horario y con registro de cada publicación.",
    aplica: "Respeta los topes anti-baneo: máximo 2 posts al día, mínimo 4 horas entre posts, solo entre 09:00 y 21:00, y control anti-duplicados por hash de contenido." },
  { id: "crecimiento", nombre: "Crecimiento", zona: "Ventas", rol: "Recolecta posibles clientes en Google Maps, la web, Instagram y Facebook",
    resumen: "Busca negocios y pymes que podrían ser clientes de Solvatek: en Google Maps (con su API oficial), en buscadores web y en perfiles públicos de Instagram y Facebook. Junta nombre, rubro, ubicación, contacto público y su sitio web si lo tiene.",
    aplica: "Entrega cada semana la lista recolectada al Prospector, sin juzgarla. En Instagram y Facebook solo mira perfiles públicos (sus APIs oficiales no permiten búsquedas abiertas) y respeta los límites de interacción de Configuración. No contacta a nadie." },
  { id: "prospector", nombre: "Prospector", zona: "Ventas", rol: "Analiza lo recolectado y decide si es viable",
    resumen: "Revisa cada negocio que trae Crecimiento y decide si es un prospecto viable: sin sitio web, o con un sitio caído, desactualizado, con errores o que no se ve bien en celular.",
    aplica: "Por prospecto entrega: viable o no viable, la evidencia (sin web, web caída, años sin actualizar, errores), un puntaje por potencial y un pitch por rubro listo para WhatsApp. Nadie es contactado sin tu aprobación." },
  { id: "atencion", nombre: "Atención", zona: "Ventas", rol: "Clasifica consultas y DMs, deriva a WhatsApp",
    resumen: "Revisa comentarios, DMs y consultas de Instagram, Facebook y Gmail: los clasifica (precio, técnica, saludo, spam, reclamo) y redacta la respuesta en el tono de marca.",
    aplica: "Deja cada respuesta como borrador en Aprobaciones. Lo caliente — pide cotización, deja teléfono, es urgente — lo deriva de inmediato a tu WhatsApp." },
  { id: "metricas", nombre: "Métricas", zona: "Datos", rol: "Insights, ranking e informe semanal",
    resumen: "Lee los insights de Instagram vía API y rankea el contenido por cuentas alcanzadas y multiplicador sobre la mediana, no por vistas crudas.",
    aplica: "Arma el informe semanal de la oficina y se lo pasa al Orquestador para ajustar el plan siguiente: qué temas rindieron y cuáles se descartan." },
  { id: "analista-ads", nombre: "Analista de Ads", zona: "Datos", rol: "Costo–beneficio de Meta Ads",
    resumen: "Juzga con números si la publicidad rinde o quema plata: calcula CPL, costo por venta, ROAS y el CPL máximo sano (ticket × tasa de cierre) por campaña. No crea campañas; las evalúa.",
    aplica: "Entrega un semáforo por campaña — escalar, mantener o pausar — y simula resultados antes de gastar: con X presupuesto, cuántos leads y ventas estimadas salen." },
  { id: "publicidad", nombre: "Publicidad", zona: "Ads", rol: "Campañas de Meta Ads creadas en pausa",
    resumen: "Propone campañas de Meta Ads a partir de los servicios y prospectos, y las crea siempre EN PAUSA vía la Marketing API.",
    aplica: "Ninguna campaña se activa ni cambia de presupuesto sin tu aprobación expresa. Trabaja junto al Analista de Ads, que valida el costo–beneficio antes y después." },
  { id: "guardian", nombre: "Guardián", zona: "Datos", rol: "QA final de marca y de datos",
    resumen: "La última revisión antes de que cualquier pieza llegue a tus Aprobaciones: ortografía, tono de marca, y datos duros correctos (precios, teléfono, WhatsApp, URL, paleta y logo).",
    aplica: "Bloquea lo que tenga promesas falsas, servicios que Solvatek no ofrece, datos incorrectos o cualquier marca de contenido generado. También vigila los topes anti-baneo del Publicador y de Crecimiento." },
  { id: "tendencias", nombre: "Tendencias", zona: "Contenido", rol: "Detecta tendencias y temas del rubro",
    resumen: "Vigila qué se está moviendo en el rubro en Chile: formatos, hashtags, temas y preguntas frecuentes de las pymes en Instagram, TikTok y Google, y lo convierte en ideas de contenido.",
    aplica: "Entrega cada semana una lista corta de tendencias aprovechables con el tema sugerido para Solvatek. Solo propone: nada se publica sin la cadena de aprobación normal, y se adapta la idea, nunca se copia la pieza ajena." },
  { id: "carruseles", nombre: "Carruseles", zona: "Diseño", rol: "Diseña carruseles educativos lámina por lámina",
    resumen: "Diseña los posts en formato carrusel: historias de 4 a 7 láminas con gancho, desarrollo y cierre con llamado a WhatsApp, en la misma identidad de marca que usa el Diseñador.",
    aplica: "Produce la secuencia completa de láminas en 1080×1350 lista para componer con la plantilla, con el texto de cada lámina revisado por el Redactor y el Guardián. Una idea por carrusel." },
  { id: "enriquecedor", nombre: "Enriquecedor", zona: "Ventas", rol: "Completa los datos de cada prospecto",
    resumen: "Toma los negocios que el Prospector marca como viables y completa su ficha desde fuentes públicas: teléfono, WhatsApp, Instagram, correo, sitio web y nombre del dueño o encargado.",
    aplica: "Devuelve la ficha lista para contactar, con la fuente de cada dato. Sin datos inventados: lo que no se puede verificar queda vacío y marcado como faltante." },
  { id: "licitaciones", nombre: "Licitaciones", zona: "Ventas", rol: "Busca licitaciones de software en Mercado Público",
    resumen: "Revisa Mercado Público y ChileCompra buscando compras de software, sitios web y sistemas que calcen con lo que hace Solvatek, en todo Chile.",
    aplica: "Avisa cada licitación que calza con su fecha de cierre, monto y requisitos, y descarta las que exijan requisitos imposibles. Solo avisa y resume: no se postula a nada sin tu orden expresa." },
  { id: "interaccion", nombre: "Interacción", zona: "Ventas", rol: "Calienta cuentas objetivo con interacción real",
    resumen: "Interactúa a diario con las cuentas objetivo del Prospector y de Crecimiento — comentarios con valor en sus posts y respuestas a historias — para que el seguimiento no llegue en frío.",
    aplica: "Trabaja en tandas cortas confirmadas por ti, con textos únicos por cuenta y dentro de los topes anti-baneo del Guardián (comentarios: el tope diario de Configuración, 20 por defecto). Nada de mensajes masivos ni comentarios de relleno." },
  { id: "reputacion", nombre: "Reputación", zona: "Datos", rol: "Gestiona reseñas y la ficha de Google",
    resumen: "Cuida la reputación pública de Solvatek: detecta reseñas nuevas en Google, redacta la respuesta en el tono de marca y prepara pedidos de reseña para clientes contentos.",
    aplica: "Deja cada respuesta como borrador en Aprobaciones y avisa de inmediato si aparece una reseña negativa. Prohibido inventar reseñas: solo clientes reales, y nada se responde sin tu aprobación." },
];
// APIs que usa cada agente (ids de Conectores) y para qué. `sinConector`
// nombra lo que necesitaría y todavía no se puede conectar desde el panel.
const APIS_AGENTE = {
  orquestador: { apis: [["gmail", "avisos y resumen de la semana"], ["calendar", "calendario de publicaciones"]] },
  disenador: { apis: [["gemini", "generar y editar las piezas de imagen con las referencias de marca"]] },
  redactor: { apis: [["gemini", "redactar copys, títulos y hashtags"]] },
  seo: { apis: [] },
  publicador: { apis: [["instagram", "publicar los posts aprobados"], ["facebook", "publicar en la Página"], ["calendar", "agendar las publicaciones"]] },
  crecimiento: { apis: [["google-maps", "buscar negocios por rubro y zona"], ["instagram", "revisar perfiles públicos"], ["facebook", "revisar Páginas públicas"]] },
  prospector: { apis: [["google-maps", "datos del negocio y su sitio web"]] },
  atencion: { apis: [["instagram", "leer y responder DMs y comentarios"], ["facebook", "mensajes de la Página"]] },
  metricas: { apis: [["instagram", "insights: alcance, seguidores, mejores posts"], ["facebook", "insights de la Página"], ["gmail", "enviar el informe semanal"]] },
  "analista-ads": { apis: [["meta-ads", "gasto, leads y resultados por campaña"]] },
  publicidad: { apis: [["meta-ads", "crear campañas en pausa"]] },
  guardian: { apis: [] },
  tendencias: { apis: [], sinConector: "Búsqueda pública en Google, Instagram y TikTok: hoy no hay una API conectada para esto." },
  carruseles: { apis: [["gemini", "generar las láminas del carrusel"]] },
  enriquecedor: { apis: [["google-maps", "teléfono, sitio y dirección del negocio"], ["instagram", "perfil público del negocio"]] },
  licitaciones: { apis: [["mercado-publico", "licitaciones activas de software"]] },
  interaccion: { apis: [["instagram", "comentar y responder historias"]] },
  reputacion: { apis: [], sinConector: "Google Business Profile (reseñas): necesita autorización de Google y todavía no está en Conectores." },
};
for (const a of AGENTES) {
  const m = APIS_AGENTE[a.id] || { apis: [] };
  a.apis = m.apis.map(([id, uso]) => ({ id, uso }));
  if (m.sinConector) a.sinConector = m.sinConector;
}


// Estados posibles de un trabajo en la cola.
export const ESTADOS = ["en_cola", "trabajando", "esperando_aprobacion", "aprobado", "publicado", "rechazado", "bloqueado"];

// Hash simple y estable para anti-duplicados (mismo contenido = mismo hash).
export function hashContenido(texto) {
  let h = 5381;
  for (let i = 0; i < texto.length; i++) h = ((h << 5) + h + texto.charCodeAt(i)) >>> 0;
  return "h" + h.toString(16);
}

// Temas reales de Solvatek (los de sus primeros posts publicados).
export const TEMAS_SEMANALES = [
  {
    tema: "Páginas web que venden",
    keyword: "desarrollo web Chile",
    titular: "Tu negocio necesita una web que venda, no un folleto",
    copy: "Creamos páginas web a medida para pymes de todo Chile: rápidas, con WhatsApp a un toque y listas para que te encuentren en Google. Escríbenos y cotiza la tuya.",
    hashtags: ["DesarrolloWeb", "PymesChile", "Chile", "Solvatek"],
    imagen: "assets/post-web.png",
  },
  {
    tema: "Sistema de gestión para tu empresa",
    keyword: "sistema de gestión empresas Chile",
    titular: "Ordena tu empresa: inventario, facturas y gastos en un solo sistema",
    copy: "Deja las planillas sueltas. Un sistema de gestión a medida ordena tu inventario, tus facturas y tus gastos en un solo lugar. Hecho para tu negocio, no al revés.",
    hashtags: ["GestionEmpresarial", "ERP", "PymesChile", "Solvatek"],
    imagen: "assets/post-gestion.png",
  },
  {
    tema: "Que te encuentren en Google",
    keyword: "posicionamiento web Chile",
    titular: "Si no apareces en Google, tus clientes encuentran a otro",
    copy: "Posicionamiento para que cuando busquen tu rubro en Chile o desde el extranjero, aparezcas tú. Web rápida, ficha de Google ordenada y contenido que responde lo que tus clientes preguntan.",
    hashtags: ["SEO", "GoogleBusiness", "Chile", "Solvatek"],
    imagen: "assets/post-seo.png",
  },
];

// Lunes de la semana (YYYY-MM-DD) según la hora de Santiago: es la clave
// con la que se guarda y se busca el plan semanal en D1.
export function inicioSemana(fecha = new Date()) {
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(fecha);
  const d = new Date(local + "T00:00:00Z");
  const desdeLunes = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - desdeLunes);
  return d.toISOString().slice(0, 10);
}

// El Orquestador crea el plan: por cada tema, trabajos encadenados
// Diseñador -> Redactor -> SEO -> Guardián -> (aprobación) -> Publicador.
// Los ids llevan la semana para que los planes de semanas distintas no
// choquen en la base.
export function crearPlanSemanal(fechaISO = inicioSemana()) {
  const trabajos = [];
  let n = 0;
  for (const tema of TEMAS_SEMANALES) {
    const base = { semana: fechaISO, tema: tema.tema, hash: hashContenido(tema.tema + "|" + tema.copy) };
    trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "disenador", tipo: "pieza_imagen", estado: "trabajando", detalle: tema.titular, imagen: tema.imagen, ...base });
    trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "redactor", tipo: "copy", estado: "en_cola", detalle: tema.copy, hashtags: tema.hashtags, ...base });
    trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "seo", tipo: "keyword", estado: "en_cola", detalle: tema.keyword, ...base });
    trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "guardian", tipo: "revision", estado: "en_cola", detalle: "QA de marca, datos y regla sin marcas de IA", ...base });
    // El post pasa a tu aprobación recién cuando aprobaste sus cuatro piezas (avanzarCola).
    trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "publicador", tipo: "publicacion", estado: "en_cola", detalle: "Post de imagen 1080x1350 — Instagram y Facebook", ...base });
  }
  // Trabajos fijos de la semana
  trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "crecimiento", tipo: "recoleccion_prospectos", estado: "trabajando", detalle: "Recolectar negocios de Chile y el extranjero en Google Maps, la web, Instagram y Facebook", semana: fechaISO, tema: "Prospección", hash: hashContenido("recoleccion|" + fechaISO) });
  trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "prospector", tipo: "analisis_prospectos", estado: "en_cola", detalle: "Analizar lo recolectado: sin web o con web caída, desactualizada o con errores = viable", semana: fechaISO, tema: "Prospección", hash: hashContenido("prospeccion|" + fechaISO) });
  trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "metricas", tipo: "informe_semanal", estado: "en_cola", detalle: "Informe semanal: alcance, seguidores y mejores posts", semana: fechaISO, tema: "Informe", hash: hashContenido("informe|" + fechaISO) });
  trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "analista-ads", tipo: "informe_ads", estado: "en_cola", detalle: "Costo–beneficio de Ads: CPL, CPA, ROAS y semáforo", semana: fechaISO, tema: "Ads", hash: hashContenido("ads|" + fechaISO) });
  return trabajos;
}

export function estadoInicial(fechaISO = inicioSemana()) {
  return {
    marca: "Solvatek",
    semana: fechaISO,
    agentes: AGENTES.map((a) => ({ ...a, estado: "sin_tareas" })),
    trabajos: crearPlanSemanal(fechaISO),
    pausado: false,
    publicados: [], // hashes ya publicados (anti-duplicados)
    conectores: [
      { id: "instagram", nombre: "Instagram (@solvatek.cl)", estado: "por_conectar", via: "Meta Graph API — pega el token de la Página Solvatek.cl en el campo API de la derecha" },
      { id: "facebook", nombre: "Facebook (Solvatek.cl)", estado: "por_conectar", via: "Meta Graph API — pega el token de la Página Solvatek.cl en el campo API de la derecha" },
      { id: "meta-ads", nombre: "Meta Ads", estado: "sin_verificar", via: "Meta Marketing API — sin verificar: aún no hay una prueba real contra la API de anuncios (el token de la Página normalmente no da acceso a Ads)" },
      { id: "gmail", nombre: "Gmail", estado: "por_conectar", via: "Gmail API — sin credenciales: los avisos e informes por correo todavía no funcionan" },
      { id: "calendar", nombre: "Google Calendar", estado: "por_conectar", via: "Calendar API" },
      { id: "google-maps", nombre: "Google Maps (búsqueda de negocios)", estado: "por_conectar", via: "Google Maps Places API: para que Crecimiento encuentre negocios sin web o con web desactualizada. Se crea en Google Cloud Console con la «Places API (New)» activada." },
      { id: "gemini", nombre: "Gemini (imágenes y textos)", estado: "por_conectar", via: "Gemini API de Google: para que el Diseñador y Carruseles generen las piezas y el Redactor los textos. La API se crea en Google AI Studio y se pega en el campo de la derecha." },
      { id: "mercado-publico", nombre: "Mercado Público (licitaciones)", estado: "por_conectar", via: "API de Mercado Público/ChileCompra: para que Licitaciones revise compras de software. El ticket es gratuito: se pide en api.mercadopublico.cl y se pega en el campo de la derecha." },
    ],
  };
}

// Deriva el estado visible de cada agente desde la cola.
export function sincronizarAgentes(estado) {
  for (const agente of estado.agentes) {
    const mios = estado.trabajos.filter((t) => t.agente === agente.id);
    if (mios.some((t) => t.estado === "trabajando")) agente.estado = "trabajando";
    else if (mios.some((t) => t.estado === "esperando_aprobacion")) agente.estado = "esperando_aprobacion";
    else if (mios.some((t) => t.estado === "bloqueado")) agente.estado = "bloqueado";
    else if (mios.length && mios.every((t) => ["aprobado", "publicado", "rechazado"].includes(t.estado))) agente.estado = "listo";
    else if (mios.length) agente.estado = "en_cola";
    else agente.estado = "sin_tareas";
    agente.tareaActual = (mios.find((t) => t.estado === "trabajando") || mios.find((t) => t.estado === "esperando_aprobacion") || null)?.detalle || null;
  }
  return estado;
}

// --- Avance de la cola: lo terminado va a tu aprobación ---
// Ningún trabajo se queda en "trabajando" o "en_cola" si ya está hecho.
// Devuelve solo los trabajos que cambian, con `desde` (estado anterior)
// para que el almacén actualice únicamente si nadie lo cambió antes.
const CADENA = ["pieza_imagen", "copy", "keyword", "revision"];
const FINALES = ["aprobado", "publicado", "rechazado"];
// "IA" en mayúsculas como palabra suelta; el resto sin importar mayúsculas.
const MARCAS_GENERADO = { test: (s) => /\bIA\b/.test(s) || /\b(inteligencia artificial|generad[oa]s? (por|con)|chatgpt|gemini|midjourney|dall-?e)\b/i.test(s) };

// Trabajos que no pueden terminar sin una fuente de datos real conectada.
const SIN_FUENTE = {
  recoleccion_prospectos: "Bloqueado: la búsqueda en Google Maps aún no está activa. Primero pega la API de Google Maps en Conectores.",
  analisis_prospectos: "Bloqueado: espera la lista que recolecta Crecimiento.",
  lista_prospectos: "Bloqueado: espera la lista que recolecta Crecimiento.", // trabajos de planes anteriores
  informe_semanal: "Bloqueado: falta conectar la lectura de insights de Instagram (API de Meta). Sin datos reales no hay informe que aprobar.",
  informe_ads: "Bloqueado: falta conectar Meta Ads. Sin datos de campañas no hay informe que aprobar.",
};

// QA del Guardián sobre las piezas de un tema: chequeos concretos.
export function revisarTema(piezas, publicados = []) {
  const pieza = piezas.find((t) => t.tipo === "pieza_imagen");
  const copy = piezas.find((t) => t.tipo === "copy");
  const tags = (copy && copy.hashtags) || [];
  const texto = [pieza && pieza.detalle, copy && copy.detalle, tags.join(" ")].join(" ");
  const chequeos = [
    ["imagen de la pieza", !!(pieza && pieza.imagen)],
    ["texto del post", !!(copy && copy.detalle && copy.detalle.trim())],
    [`${tags.length} hashtags (máximo 5)`, tags.length <= 5],
    ["sin marcas de contenido generado", !MARCAS_GENERADO.test(texto)],
    ["no repite un post ya publicado", !piezas.some((t) => publicados.includes(t.hash))],
  ];
  const fallas = chequeos.filter(([, ok]) => !ok).map(([n]) => n);
  return { ok: fallas.length === 0, resumen: chequeos.map(([n, ok]) => `${ok ? "✓" : "✗"} ${n}`).join(" · "), fallas };
}

function hecho(t) {
  if (t.tipo === "pieza_imagen") return !!t.imagen;
  if (t.tipo === "copy" || t.tipo === "keyword") return !!(t.detalle && t.detalle.trim());
  return false;
}

export function avanzarCola(trabajos, publicados = []) {
  const cambios = [];
  const cambiar = (t, estado, extra = {}) => cambios.push({ ...t, ...extra, estado, desde: t.estado });
  const pendiente = (t) => t.estado === "trabajando" || t.estado === "en_cola";

  const temas = new Map();
  for (const t of trabajos) if (CADENA.includes(t.tipo) || t.tipo === "publicacion") {
    if (!temas.has(t.tema)) temas.set(t.tema, []);
    temas.get(t.tema).push(t);
  }
  for (const grupo of temas.values()) {
    const post = grupo.find((t) => t.tipo === "publicacion");
    const piezas = grupo.filter((t) => CADENA.includes(t.tipo));
    // Si ya decidiste el post completo, sus piezas siguen esa decisión.
    if (post && FINALES.includes(post.estado)) {
      const rechazado = post.estado === "rechazado";
      for (const t of piezas) if (pendiente(t))
        cambiar(t, rechazado ? "rechazado" : "aprobado", rechazado ? { motivoRechazo: "El post de este tema fue rechazado" + (post.motivoRechazo ? ": " + post.motivoRechazo : "") } : {});
      continue;
    }
    for (const t of piezas) {
      if (!pendiente(t)) continue;
      if (t.tipo === "revision") {
        const listas = piezas.filter((x) => x.tipo !== "revision").every((x) => hecho(x) || FINALES.includes(x.estado) || x.estado === "esperando_aprobacion");
        if (!listas) continue;
        const qa = revisarTema(piezas, publicados);
        if (qa.ok) cambiar(t, "esperando_aprobacion", { detalle: "QA de marca y datos: " + qa.resumen });
        else cambiar(t, "bloqueado", { detalle: "QA de marca y datos: " + qa.resumen, motivoRechazo: "Bloqueado por el Guardián: " + qa.fallas.join(", ") });
      } else if (hecho(t)) cambiar(t, "esperando_aprobacion");
    }
    // El post va a aprobación cuando aprobaste sus cuatro piezas.
    if (post && pendiente(post) && piezas.length && piezas.every((t) => t.estado === "aprobado")) cambiar(post, "esperando_aprobacion");
  }
  for (const t of trabajos) if (SIN_FUENTE[t.tipo] && pendiente(t)) cambiar(t, "bloqueado", { motivoRechazo: SIN_FUENTE[t.tipo] });
  return cambios;
}

// Aprobar: solo trabajos en esperando_aprobacion. Al aprobar una
// publicación, pasa a "aprobado" y su hash entra a publicados al publicar.
export function aprobar(estado, trabajoId) {
  const t = estado.trabajos.find((x) => x.id === trabajoId);
  if (!t) return { ok: false, error: "trabajo no encontrado" };
  if (t.estado !== "esperando_aprobacion") return { ok: false, error: `no se puede aprobar en estado ${t.estado}` };
  if (t.tipo === "publicacion") {
    if (estado.publicados.includes(t.hash)) return { ok: false, error: "duplicado: ese contenido ya fue publicado" };
    t.estado = "publicado";
    estado.publicados.push(t.hash);
  } else {
    t.estado = "aprobado";
  }
  return { ok: true, trabajo: t };
}

export function rechazar(estado, trabajoId, motivo = "") {
  const t = estado.trabajos.find((x) => x.id === trabajoId);
  if (!t) return { ok: false, error: "trabajo no encontrado" };
  if (t.estado !== "esperando_aprobacion") return { ok: false, error: `no se puede rechazar en estado ${t.estado}` };
  t.estado = "rechazado";
  t.motivoRechazo = motivo;
  return { ok: true, trabajo: t };
}

// --- Analista de Ads: costo–beneficio ---
// cplMaximo: si cierras 1 de cada N leads, puedes pagar hasta margen/N por lead.
export function analizarAds({ gasto, leads, ventas, ticketPromedio, margen = 1, tasaCierre = 0.2 }) {
  const cpl = leads > 0 ? gasto / leads : null;
  const cpa = ventas > 0 ? gasto / ventas : null;
  const ingresos = ventas * ticketPromedio;
  const roas = gasto > 0 ? ingresos / gasto : null;
  const cplMaximo = ticketPromedio * margen * tasaCierre;
  let semaforo = "pausar";
  if (cpl !== null && cpl <= cplMaximo && ventas > 0) semaforo = "escalar";
  else if (cpl !== null && cpl <= cplMaximo * 1.25 && ventas > 0) semaforo = "mantener";
  return { cpl, cpa, ingresos, roas, cplMaximo, semaforo };
}

export function simularAds({ presupuesto, cplEstimado, tasaCierre = 0.2, ticketPromedio }) {
  const leads = cplEstimado > 0 ? Math.floor(presupuesto / cplEstimado) : 0;
  const ventas = Math.floor(leads * tasaCierre);
  return { leads, ventas, ingresosEstimados: ventas * ticketPromedio };
}

// Pausa general: se fija desde el panel, sin clave (orden de Carlos, 2026-12-03).
export function fijarPausa(estado, pausar) {
  estado.pausado = !!pausar;
  return estado;
}

// Desconexión lógica de un conector: el sistema deja de usarlo hasta
// que se reconecte desde el panel (sin clave, orden de Carlos 2026-12-03).
export function fijarConector(estado, id, conectar) {
  const c = estado.conectores.find((x) => x.id === id);
  if (!c) return { ok: false, error: "conector no encontrado" };
  if (conectar) {
    c.desconectado = false;
    c.estado = c.base || "conectado";
  } else {
    if (!c.base) c.base = c.estado;
    c.desconectado = true;
    c.estado = "desconectado";
  }
  return { ok: true, conector: c };
}
