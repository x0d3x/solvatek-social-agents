// Lógica pura del sistema: agentes, cola de trabajos, aprobaciones,
// anti-duplicados y analítica de Ads. Sin dependencias externas: corre igual en
// Cloudflare Workers, en Node (servidor local) y en los tests.

import { copyDetallado } from "./redaccion.js";

export const AGENTES = [
  { id: "orquestador", nombre: "Orquestador", zona: "Central", rol: "Planifica la semana y reparte tareas",
    resumen: "El cerebro del sistema: arma el plan semanal de contenido, crea los trabajos en la cola, los reparte entre los agentes y sigue que cada pieza avance. Solo los anuncios esperan tu aprobación. No produce contenido ni publica.",
    aplica: "Aplica el plan de 3 posts por semana (uno por servicio) y la cadena Diseñador → Redactor → SEO → Guardián por cada tema, una historia por tema (Historias → Diseñador → Guardián → Publicador), un anuncio semanal (Publicidad → Diseñador → Redactor → Guardián), más las tareas semanales de Crecimiento, Prospector, Métricas y Analista de Ads." },
  { id: "disenador", nombre: "Diseñador", zona: "Diseño", rol: "Genera las piezas de imagen con la identidad de marca",
    resumen: "Crea las piezas de imagen de cada post siguiendo la identidad de Solvatek: paleta negro/naranjo/blanco, formatos 1080×1350 y 1080×1080, sin video ni narrador.",
    aplica: "Genera una ilustración por tema y la compone en la plantilla de marca con titular, logo y pie con WhatsApp y sitio web. Además atiende los encargos de Publicidad (piezas de anuncio más llamativas) y de Historias (piezas verticales 9:16), generadas con Gemini con su texto dentro de la imagen. La pieza final no dice ni muestra que es contenido generado." },
  { id: "redactor", nombre: "Redactor", zona: "Contenido", rol: "Copys, títulos y hashtags",
    resumen: "Escribe el texto de cada post en español con tuteo: gancho en el primer renglón, beneficio concreto para la pyme y llamado a escribir por WhatsApp.",
    aplica: "Entrega el copy junto a la pieza del Diseñador, con máximo 5 hashtags relevantes y sin repetir textos entre posts (anti-duplicados)." },
  { id: "seo", nombre: "SEO", zona: "Contenido", rol: "Keywords y descubribilidad",
    resumen: "Define la keyword objetivo de cada servicio (desarrollo web, sistemas de gestión, posicionamiento) con alcance Chile y el extranjero, y optimiza bio, nombre y títulos del perfil.",
    aplica: "Revisa cada borrador contra su keyword antes de que pase al Publicador: que el texto responda lo que los clientes buscan en Google e Instagram." },
  { id: "publicador", nombre: "Publicador", zona: "Publicación", rol: "Cola y publicación vía API oficial de Meta",
    resumen: "Es el inspector final: publica automáticamente en Instagram @solvatek.cl y la Página de Facebook, vía la API oficial de Meta, solo las piezas que pasan todas sus verificaciones, y registra cada publicación.",
    aplica: "Verifica Guardián, texto, imagen con texto y paleta de marca, anti-duplicados, token e Instagram conectado. Respeta los intervalos: máximo 2 posts al día, mínimo 4 horas entre posts, solo entre 09:00 y 21:00; si Meta marca límite se pausa 24 horas. Si retiene una pieza pide otra imagen, hasta 3 generaciones; si la tercera no pasa queda bloqueada con el motivo en Errores." },
  { id: "crecimiento", nombre: "Crecimiento", zona: "Ventas", rol: "Recolecta posibles clientes en Google Maps",
    resumen: "Busca negocios y pymes que podrían ser clientes de Solvatek en Google Maps (con su API oficial). Junta nombre, rubro, ubicación, contacto público y su sitio web si lo tiene.",
    aplica: "Entrega cada semana la lista recolectada al Prospector, sin juzgarla. No analiza perfiles de Instagram o Facebook, no lee seguidores y no sigue a nadie: eso lo haces tú a mano (pestaña Prospectos). No contacta a nadie." },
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
    resumen: "Propone un anuncio por semana de uno de los servicios y le encarga al Diseñador una pieza más llamativa que la de un post normal. Arma la campaña de Meta Ads y la deja siempre EN PAUSA.",
    aplica: "Trabaja en conjunto con el Diseñador: le pasa el encargo (servicio, titular, idea visual) y espera la pieza. Antes de pedirte aprobación, el anuncio pasa por el Redactor (texto) y el Guardián (calidad y contexto). Ninguna campaña se activa ni cambia de presupuesto sin tu aprobación expresa; el Analista de Ads valida el costo–beneficio." },
  { id: "historias", nombre: "Historias", zona: "Publicación", rol: "Planifica y encarga las historias de Instagram",
    resumen: "Arma las historias de Instagram de la semana: una por cada tema del plan. Le encarga al Diseñador una pieza vertical 9:16 con una frase corta, la paleta de marca y el rubro de Solvatek, igual que Publicidad le encarga la pieza del anuncio.",
    aplica: "Su regla de diseño: 1080×1920, fondo negro #171310 con acentos naranjo #FF5C00 y texto blanco, una frase de máximo 60 caracteres dentro de la imagen, una bajada con el servicio y solvatek.cl, y las zonas de arriba y abajo libres para la interfaz de Instagram. El Guardián la revisa y el Publicador la sube como historia, sin esperar tu aprobación (es contenido orgánico), máximo una al día y en el horario de Configuración." },
  { id: "vigia", nombre: "Vigía", zona: "Datos", rol: "Cuenta lo publicado y avisa el riesgo de bloqueo",
    resumen: "Revisa cada 30 minutos lo que está publicado en Instagram @solvatek.cl y en la Página de Facebook, también lo que subes a mano: cuenta posts, historias, comentarios y respuestas, y el cupo de publicación de la API de Meta.",
    aplica: "Compara esos números con los topes de Configuración y avisa en Analíticas y en Errores cuando hay riesgo de bloqueo (muchos posts seguidos, posts repetidos, demasiadas historias, cupo de la API alto). Con riesgo, el Publicador espera. Solo lee: no publica ni borra nada." },
  { id: "guardian", nombre: "Guardián", zona: "Datos", rol: "QA final de marca y de datos",
    resumen: "La revisión de calidad antes de que una pieza pase al Publicador (o, si es un anuncio, a tus Aprobaciones): ortografía, tono de marca, y datos duros correctos (precios, teléfono, WhatsApp, URL, paleta y logo).",
    aplica: "Bloquea lo que tenga promesas falsas, servicios que Solvatek no ofrece, datos incorrectos o cualquier marca de contenido generado. También vigila los topes anti-baneo del Publicador y de Crecimiento." },
  { id: "tendencias", nombre: "Tendencias", zona: "Contenido", rol: "Detecta tendencias y temas del rubro",
    resumen: "Vigila qué se está moviendo en el rubro en Chile: formatos, hashtags, temas y preguntas frecuentes de las pymes en Instagram, TikTok y Google, y lo convierte en ideas de contenido.",
    aplica: "Entrega cada semana una lista corta de tendencias aprovechables con el tema sugerido para Solvatek. Solo propone: nada se publica sin la cadena de aprobación normal, y se adapta la idea, nunca se copia la pieza ajena." },
  { id: "carruseles", nombre: "Carruseles", zona: "Diseño", rol: "Diseña carruseles educativos lámina por lámina",
    resumen: "Diseña los posts en formato carrusel: historias de 4 a 7 láminas con gancho, desarrollo y cierre con llamado a WhatsApp, en la misma identidad de marca que usa el Diseñador.",
    aplica: "Produce la secuencia completa de láminas en 1080×1350 lista para componer con la plantilla, con el texto de cada lámina revisado por el Redactor y el Guardián. Una idea por carrusel." },
  { id: "enriquecedor", nombre: "Enriquecedor", zona: "Ventas", rol: "Completa los datos de cada prospecto",
    resumen: "Toma los negocios que el Prospector marca como viables y completa su ficha desde Google Maps y la web pública del negocio: teléfono, WhatsApp, correo, sitio web y el Instagram que aparezca en su web. No revisa perfiles de Instagram ni Facebook.",
    aplica: "Devuelve la ficha lista para contactar, con la fuente de cada dato. Sin datos inventados: lo que no se puede verificar queda vacío y marcado como faltante." },
  { id: "interaccion", nombre: "Interacción", zona: "Ventas", rol: "Responde comentarios automáticamente",
    resumen: "Responde automáticamente los comentarios de los posts de Solvatek en Instagram, con textos revisados en el tono de marca.",
    aplica: "Nunca entrega cifras ni precios en los comentarios: deriva a WhatsApp cuando corresponde (consultas de precio o de un proyecto). Respeta el tope diario de respuestas y no repite el mismo texto. Nada de mensajes masivos ni comentarios de relleno." },
  { id: "reputacion", nombre: "Reputación", zona: "Datos", rol: "Gestiona reseñas y la ficha de Google",
    resumen: "Cuida la reputación pública de Solvatek: detecta reseñas nuevas en Google, redacta la respuesta en el tono de marca y prepara pedidos de reseña para clientes contentos.",
    aplica: "Deja cada respuesta como borrador en Aprobaciones y avisa de inmediato si aparece una reseña negativa. Prohibido inventar reseñas: solo clientes reales, y nada se responde sin tu aprobación." },
  { id: "casos-de-exito", nombre: "Casos de éxito", zona: "Contenido", rol: "Convierte proyectos entregados en casos de éxito",
    resumen: "Toma los proyectos que Solvatek ya entregó y los convierte en casos de éxito: el problema del cliente, lo que se construyó y el resultado, listos para posts y para el sitio.",
    aplica: "Solo usa clientes y resultados reales, sin cifras inventadas ni promesas falsas, y no nombra al cliente sin su permiso. Le entrega la lista de clientes entregados a Reputación para pedir reseñas." },
  { id: "correo", nombre: "Correo", zona: "Ventas", rol: "Correo con prospectos y clientes (DESHABILITADO)", deshabilitado: true,
    resumen: "Agente de correo para el seguimiento de prospectos y clientes. Hoy está DESHABILITADO: no lee ni envía ningún correo.",
    aplica: "Solo se activa por orden expresa de Carlos. Mientras tanto no recibe trabajo ni se conecta a ninguna cuenta." },
  { id: "whatsapp", nombre: "WhatsApp", zona: "Ventas", rol: "Mensajes de WhatsApp con prospectos (DESHABILITADO)", deshabilitado: true,
    resumen: "Agente de WhatsApp para atender y hacer seguimiento a prospectos. Hoy está DESHABILITADO: no lee ni envía ningún mensaje.",
    aplica: "Solo se activa por orden expresa de Carlos. Mientras tanto los contactos calientes se derivan a tu WhatsApp personal, como siempre." },
];
// APIs que usa cada agente (ids de Conectores) y para qué. `sinConector`
// nombra lo que necesitaría y todavía no se puede conectar desde el panel.
const APIS_AGENTE = {
  orquestador: { apis: [["gmail", "avisos y resumen de la semana"]] },
  disenador: { apis: [["gemini", "generar las piezas de imagen y las de los anuncios que encarga Publicidad"]] },
  redactor: { apis: [["gemini", "redactar copys, títulos y hashtags"]] },
  seo: { apis: [] },
  publicador: { apis: [["instagram", "publicar los posts que pasan la inspección final"], ["facebook", "publicar en la Página"]] },
  crecimiento: { apis: [["google-maps", "buscar negocios por rubro y zona"]] },
  prospector: { apis: [["google-maps", "datos del negocio y su sitio web"]] },
  atencion: { apis: [["instagram", "leer y responder DMs y comentarios"], ["facebook", "mensajes de la Página"]] },
  metricas: { apis: [["instagram", "insights: alcance, seguidores, mejores posts"], ["facebook", "insights de la Página"], ["gmail", "enviar el informe semanal"]] },
  "analista-ads": { apis: [["meta-ads", "gasto, leads y resultados por campaña"]] },
  publicidad: { apis: [["meta-ads", "crear campañas en pausa"], ["gemini", "la pieza del anuncio que genera el Diseñador por su encargo"]] },
  guardian: { apis: [] },
  vigia: { apis: [["instagram", "leer los posts, historias y el cupo de publicación de @solvatek.cl"], ["facebook", "leer los posts de la Página"]] },
  historias: { apis: [["gemini", "la pieza vertical de la historia que genera el Diseñador por su encargo"], ["instagram", "el Publicador sube la historia"]] },
  tendencias: { apis: [], sinConector: "Búsqueda pública en Google, Instagram y TikTok: hoy no hay una API conectada para esto." },
  carruseles: { apis: [["gemini", "generar las láminas del carrusel"]] },
  enriquecedor: { apis: [["google-maps", "teléfono, sitio y dirección del negocio"]] },
  interaccion: { apis: [["instagram", "comentar y responder historias"]] },
  reputacion: { apis: [], sinConector: "Google Business Profile (reseñas): necesita autorización de Google y todavía no está en Conectores." },
  "casos-de-exito": { apis: [] },
  correo: { apis: [], sinConector: "Deshabilitado por decisión de Carlos: no se conecta a ninguna cuenta de correo." },
  whatsapp: { apis: [], sinConector: "Deshabilitado por decisión de Carlos: no se conecta a WhatsApp." },
};
// Con qué agentes trabaja cada uno y para qué (detalle del panel).
const TRABAJA_CON = {
  orquestador: [["metricas", "le entrega el informe semanal para ajustar el plan"], ["tendencias", "le propone los temas de la semana"], ["disenador", "recibe los temas del plan"], ["publicidad", "recibe el anuncio semanal del plan"], ["crecimiento", "recibe las tareas de captación"]],
  disenador: [["orquestador", "le asigna los temas de la semana"], ["publicidad", "le encarga la pieza del anuncio"], ["historias", "le encarga la pieza de cada historia"], ["redactor", "escribe el copy de cada pieza"], ["guardian", "revisa sus piezas"], ["publicador", "publica sus piezas y puede pedirle otra imagen"]],
  redactor: [["disenador", "escribe el copy de su pieza"], ["seo", "ajusta el texto a la keyword"], ["publicidad", "escribe el texto del anuncio"], ["carruseles", "escribe el texto de las láminas"], ["guardian", "revisa sus textos"]],
  seo: [["redactor", "revisa su copy contra la keyword"], ["guardian", "le pasa el borrador revisado"]],
  publicador: [["guardian", "publica solo lo que pasó la revisión"], ["disenador", "le pide otra imagen si la pieza no pasa"], ["metricas", "le deja cada publicación para medirla"], ["interaccion", "le deja los posts publicados para responder comentarios"]],
  crecimiento: [["prospector", "le entrega los negocios encontrados"]],
  prospector: [["crecimiento", "recibe los negocios encontrados"], ["enriquecedor", "completa la ficha de cada prospecto viable"]],
  atencion: [["interaccion", "recibe las consultas que llegan por comentarios"], ["reputacion", "coordina las respuestas públicas"], ["guardian", "revisa sus borradores"]],
  metricas: [["publicador", "mide cada publicación real"], ["orquestador", "le entrega el informe semanal"], ["analista-ads", "comparte los resultados de los anuncios"]],
  "analista-ads": [["publicidad", "valida el costo–beneficio de sus campañas"], ["metricas", "usa los resultados medidos"]],
  vigia: [["publicador", "le avisa cuando hay riesgo de bloqueo para que espere"], ["interaccion", "cuenta sus respuestas a comentarios"], ["metricas", "comparte lo que lee de la cuenta"]],
  historias: [["orquestador", "recibe los temas de la semana"], ["disenador", "le encarga la pieza vertical de cada historia"], ["guardian", "revisa la historia"], ["publicador", "sube la historia a Instagram"]],
  publicidad: [["disenador", "le encarga la pieza llamativa del anuncio"], ["redactor", "escribe el texto del anuncio"], ["guardian", "revisa calidad y contexto del anuncio"], ["analista-ads", "valida el costo–beneficio"]],
  guardian: [["disenador", "revisa sus piezas"], ["redactor", "revisa sus textos"], ["seo", "revisa el borrador final"], ["publicidad", "revisa el anuncio"], ["historias", "revisa las historias"], ["carruseles", "revisa las láminas"], ["publicador", "vigila sus topes"]],
  tendencias: [["orquestador", "le propone los temas de la semana"], ["redactor", "le pasa ideas para los textos"]],
  carruseles: [["redactor", "escribe el texto de las láminas"], ["guardian", "revisa las láminas"]],
  enriquecedor: [["prospector", "completa las fichas de los prospectos viables"]],
  interaccion: [["publicador", "responde comentarios de lo publicado"], ["atencion", "le deriva las consultas"], ["guardian", "usa textos revisados"]],
  reputacion: [["atencion", "coordina las respuestas públicas"], ["guardian", "revisa sus respuestas"], ["casos-de-exito", "recibe la lista de clientes entregados para pedir reseñas"]],
  "casos-de-exito": [["redactor", "le pasa casos reales para los textos"], ["reputacion", "le entrega la lista de clientes entregados"], ["guardian", "revisa que todo sea real y sin promesas falsas"]],
  correo: [],
  whatsapp: [],
};
for (const a of AGENTES) {
  a.trabajaCon = (TRABAJA_CON[a.id] || []).map(([id, para]) => ({ id, para }));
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
    eje: "Presencia digital y ventas online",
    keyword: "desarrollo web Chile",
    titular: "Tu negocio necesita una web que venda, no un folleto",
    copy: "Creamos páginas web a medida para pymes de todo Chile: rápidas, con WhatsApp a un toque y listas para que te encuentren en Google. Escríbenos y cotiza la tuya.",
    hashtags: ["DesarrolloWeb", "PymesChile", "Chile", "Solvatek"],
    imagen: "assets/post-web.png",
    anuncio: {
      titular: "¿Tu web vende o solo decora?",
      texto: "Páginas web a medida para pymes: rápidas, con WhatsApp a un toque y listas para Google. Cotiza por WhatsApp.",
      escena: "un celular enorme que sale de la pantalla de un notebook, con un botón de WhatsApp brillante y una flecha de ventas que sube con fuerza",
      contexto: ["web", "página"],
    },
  },
  {
    tema: "Sistema de gestión para tu empresa",
    eje: "Gestión y orden interno",
    keyword: "sistema de gestión empresas Chile",
    titular: "Ordena tu empresa: inventario, facturas y gastos en un solo sistema",
    copy: "Deja las planillas sueltas. Un sistema de gestión a medida ordena tu inventario, tus facturas y tus gastos en un solo lugar. Hecho para tu negocio, no al revés.",
    hashtags: ["GestionEmpresarial", "ERP", "PymesChile", "Solvatek"],
    imagen: "assets/post-gestion.png",
    anuncio: {
      titular: "Chao planillas: todo en un sistema",
      texto: "Inventario, facturas y gastos en un solo sistema hecho para tu empresa. Escríbenos por WhatsApp y te lo mostramos.",
      escena: "una pila de planillas de papel desordenadas que se transforma en un tablero limpio con gráficos, inventario y facturas ordenadas",
      contexto: ["sistema", "inventario", "gestión"],
    },
  },
  {
    tema: "Que te encuentren en Google",
    eje: "Presencia digital y ventas online",
    keyword: "posicionamiento web Chile",
    titular: "Si no apareces en Google, tus clientes encuentran a otro",
    copy: "Posicionamiento para que cuando busquen tu rubro en Chile o desde el extranjero, aparezcas tú. Web rápida, ficha de Google ordenada y contenido que responde lo que tus clientes preguntan.",
    hashtags: ["SEO", "GoogleBusiness", "Chile", "Solvatek"],
    imagen: "assets/post-seo.png",
    anuncio: {
      titular: "Que te encuentren en Google",
      texto: "Si buscan tu rubro y no apareces, ganan otros. Posicionamos tu negocio en Google. Escríbenos por WhatsApp.",
      escena: "una lupa gigante sobre un mapa de Chile con un pin naranjo que brilla más que todos los demás resultados de búsqueda",
      contexto: ["google", "posicion"],
    },
  },
  // Temas sumados en la versión que estaba en producción (2026-12-04).
  // Sin imagen propia: el Diseñador genera la pieza con el titular.
  {
    tema: "Tu tienda online vendiendo 24/7",
    eje: "Ventas online",
    keyword: "tienda online Chile",
    titular: "Tu tienda abierta a toda hora, aunque estés durmiendo",
    copy: "Tu tienda puede vender mientras duermes. Una tienda online a medida ordena catálogo, pagos y despacho, sin depender de que te escriban por interno. Cotiza la tuya por WhatsApp.",
    hashtags: ["Ecommerce", "TiendaOnline", "PymesChile", "Solvatek"],
  },
  {
    tema: "Atención por WhatsApp sin perder mensajes",
    eje: "Automatización",
    keyword: "automatización WhatsApp empresas Chile",
    titular: "Que ningún cliente quede sin respuesta en WhatsApp",
    copy: "Respuestas rápidas, pedidos ordenados y seguimiento automático por WhatsApp, conectado con tu sistema. Menos mensajes perdidos, más ventas cerradas.",
    hashtags: ["WhatsAppBusiness", "Automatizacion", "PymesChile", "Solvatek"],
  },
  {
    tema: "Una app para tu negocio",
    eje: "Programación e informática",
    keyword: "desarrollo de apps Chile",
    titular: "Tu negocio en el bolsillo de tus clientes",
    copy: "Apps móviles a medida para que tus clientes pidan, reserven y compren desde el teléfono. Android y iPhone, pensadas para tu rubro.",
    hashtags: ["Apps", "DesarrolloMovil", "Chile", "Solvatek"],
  },
  {
    tema: "Tu web rápida y segura, sin caídas",
    eje: "Empresas que no se actualizan",
    keyword: "mantención sitios web Chile",
    titular: "Una web lenta o caída es plata que se va",
    copy: "Mantención, respaldos y seguridad para tu sitio: que cargue rápido, no se caiga y no te deje tirado justo cuando llega el cliente. Nosotros nos encargamos.",
    hashtags: ["MantencionWeb", "SeguridadWeb", "PymesChile", "Solvatek"],
  },
  {
    tema: "Deja de perder clientes por no responder",
    eje: "Gestión y orden interno",
    keyword: "CRM pymes Chile",
    titular: "Cada consulta que no respondes es una venta del de al lado",
    copy: "Un CRM a medida ordena tus contactos, cotizaciones y seguimientos: nada se pierde y cada interesado tiene su próxima acción. Orden comercial, sin planillas eternas.",
    hashtags: ["CRM", "Ventas", "PymesChile", "Solvatek"],
  },
  {
    tema: "Vende fuera de Chile con tu web",
    eje: "Dinero hoy con tecnología",
    keyword: "vender en el extranjero desde Chile web",
    titular: "Tu próximo cliente puede estar en otro país",
    copy: "Tus próximos clientes pueden estar fuera de Chile. Con una web bien hecha y posicionada, tus servicios llegan más allá: clientes del extranjero que te encuentran, cotizan y te escriben directo.",
    hashtags: ["ExportacionDeServicios", "Chile", "Remoto", "Solvatek"],
  },
  {
    tema: "La programación dejó de ser solo para programadores",
    eje: "Programación e informática",
    keyword: "qué es programar un software a medida",
    titular: "Tu negocio ya vive de programas (la pregunta es si son los tuyos)",
    copy: "Cada día tu negocio usa software hecho por otros: planillas, apps genéricas, sistemas que no calzan. Un programa a medida hace exactamente lo que tu empresa necesita, ni más ni menos. Eso es programar pensando en tu rubro.",
    hashtags: ["Programacion", "Tecnologia", "PymesChile", "Solvatek"],
  },
  {
    tema: "Dinero hoy con tecnología: vende sin vitrina",
    eje: "Dinero hoy con tecnología",
    keyword: "cómo vender por internet hoy Chile",
    titular: "Hoy puedes vender sin local, sin vitrina y sin esperar al lunes",
    copy: "Una tienda online con pagos y WhatsApp vende mientras atiendes otras cosas: el cliente mira, elige, paga y te llega el pedido. La tecnología para hacerlo ya está al alcance de cualquier pyme, también de la tuya.",
    hashtags: ["VentasOnline", "Ecommerce", "PymesChile", "Solvatek"],
  },
  {
    tema: "Lo que la tecnología le ahorra a una empresa",
    eje: "Tecnología que mejora empresas",
    keyword: "automatización empresas beneficios Chile",
    titular: "Lo que antes tomaba tres personas, hoy lo hace un sistema",
    copy: "Ingresar pedidos, cuadrar inventario, avisar vencimientos: tareas que comen horas se pueden automatizar. Un sistema a medida le devuelve ese tiempo a tu equipo para lo que sí hace crecer el negocio: vender y atender bien.",
    hashtags: ["Automatizacion", "GestionEmpresarial", "PymesChile", "Solvatek"],
  },
  {
    tema: "El costo de no actualizarse",
    eje: "Empresas que no se actualizan",
    keyword: "problemas de empresas sin tecnología Chile",
    titular: "Tus clientes ya viven en el celular (tu negocio también debería)",
    copy: "Quedarse atrás también cuesta. El negocio que sigue con papel, planillas sueltas y respuestas cuando se puede pierde clientes en silencio: el de al lado responde en minutos y aparece primero en Google. Actualizarse no es un lujo, es seguir compitiendo.",
    hashtags: ["TransformacionDigital", "PymesChile", "Chile", "Solvatek"],
  },
  {
    tema: "Automatiza lo repetitivo",
    eje: "Automatización",
    keyword: "automatizar tareas repetitivas empresa",
    titular: "Deja que el sistema haga lo repetitivo (tú haz lo que vende)",
    copy: "Lo repetitivo no debería quitarte el día. Confirmaciones, recordatorios, registros, reportes: todo lo que se repite igual cada semana lo puede hacer un sistema sin cansarse ni equivocarse. Automatizar no es reemplazar personas, es sacarles el trabajo aburrido de encima.",
    hashtags: ["Automatizacion", "Productividad", "PymesChile", "Solvatek"],
  },
  {
    tema: "Inventario sin sorpresas",
    eje: "Gestión y orden interno",
    keyword: "control de inventario pymes Chile sistema",
    titular: "Si tu inventario vive en un cuaderno, hay plata que no estás viendo",
    copy: "Quiebres de stock, productos vencidos, compras duplicadas: el desorden de inventario se paga en efectivo. Un sistema de gestión te dice qué tienes, qué falta y qué se mueve, en tiempo real y desde el celular.",
    hashtags: ["Inventario", "ERP", "PymesChile", "Solvatek"],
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

// Anuncio de la semana: rota entre los servicios que tienen anuncio, uno por semana.
const CON_ANUNCIO = TEMAS_SEMANALES.filter((t) => t.anuncio);
const nSemana = (fechaISO) => Math.floor(Date.parse(fechaISO + "T00:00:00Z") / (7 * 864e5));
const rotar = (lista, i) => lista[((i % lista.length) + lista.length) % lista.length];
export function temaAnuncio(fechaISO) {
  return rotar(CON_ANUNCIO, nSemana(fechaISO));
}

// Los 3 temas de la semana. Nunca se repite un tema cuyo post ya salió
// (yaPublicados): de los que mejor rindieron según Métricas
// (temasGanadores) se toma su eje para priorizar temas NUEVOS parecidos, y
// el resto sale de la rotación semanal. Solo si ya se publicaron todos se
// vuelve a un tema usado (con texto nuevo del Redactor).
export function temasDeLaSemana(fechaISO, temasGanadores = [], { yaPublicados = [] } = {}) {
  const usados = new Set(yaPublicados);
  const libres = TEMAS_SEMANALES.filter((t) => !usados.has(t.tema));
  const temas = [];
  const ejes = [];
  for (const nombre of temasGanadores) {
    const g = TEMAS_SEMANALES.find((x) => x.tema === nombre);
    if (g && !ejes.includes(g.eje)) ejes.push(g.eje);
  }
  // Ganador que aún no salió: va primero (pasa al reiniciar un agente con los temas de la semana).
  for (const nombre of temasGanadores) {
    const t = libres.find((x) => x.tema === nombre);
    if (t && !temas.includes(t)) temas.push(t);
    if (temas.length === 3) return temas;
  }
  for (const eje of ejes) {
    const t = libres.find((x) => x.eje === eje && !temas.includes(x));
    if (t) temas.push(t);
    if (temas.length === 3) return temas;
  }
  const base = libres.length >= 3 - temas.length ? libres : TEMAS_SEMANALES;
  for (let i = 0; temas.length < 3 && i < base.length; i++) {
    const t = rotar(base, nSemana(fechaISO) * 3 + i);
    if (!temas.includes(t)) temas.push(t);
  }
  for (let i = 0; temas.length < 3 && i < TEMAS_SEMANALES.length; i++) if (!temas.includes(TEMAS_SEMANALES[i])) temas.push(TEMAS_SEMANALES[i]);
  return temas;
}
export const PREFIJO_ANUNCIO = "Anuncio · ";
export const PREFIJO_HISTORIA = "Historia · ";
export const MAX_FRASE_HISTORIA = 60;
// Frase corta de la historia: la pregunta del anuncio del tema, que ya está
// escrita para detener el scroll.
// Si es larga se corta en una pausa natural o en una palabra completa.
export function fraseHistoria(tema) {
  const base = String(tema.historia || (tema.anuncio && tema.anuncio.titular) || tema.titular).trim();
  if (base.length <= MAX_FRASE_HISTORIA) return base;
  for (const corte of [/\s*[(:;—]\s*/, /\s*,\s*/]) {
    const pausa = base.split(corte)[0];
    if (pausa.length >= 15 && pausa.length <= MAX_FRASE_HISTORIA) return pausa;
  }
  return base.slice(0, MAX_FRASE_HISTORIA - 1).replace(/\s+\S*$/, "") + "…";
}
// Encargo de Historias al Diseñador (la regla de diseño de las historias).
export function encargoHistoria(tema) {
  return `Historia de Instagram para «${tema.tema}»: 1080×1920 (9:16), fondo negro #171310 con acentos naranjo #FF5C00 y texto blanco, una ilustración simple del servicio. Texto dentro de la imagen: la frase «${fraseHistoria(tema)}», la bajada «${tema.eje}» y solvatek.cl. Arriba y abajo sin texto (ahí va la interfaz de Instagram).`;
}
// Tema del plan al que pertenece una historia.
export function temaDeHistoria(temaHistoria) {
  return TEMAS_SEMANALES.find((x) => PREFIJO_HISTORIA + x.tema === temaHistoria) || null;
}

// Encargo de Publicidad al Diseñador: lo que debe tener la pieza del anuncio.
export function encargoAnuncio(tema) {
  return `Pieza de anuncio para «${tema.tema}», más llamativa que un post: 1080×1350, alto contraste negro y naranjo, un solo foco visual grande (${tema.anuncio.escena}). Con texto dentro de la imagen: el titular «${tema.anuncio.titular}», la bajada «${tema.eje}» y solvatek.cl.`;
}

// El Orquestador crea el plan: por cada tema, trabajos encadenados
// Diseñador -> Redactor -> SEO -> Guardián -> (aprobación) -> Publicador.
// Los ids llevan la semana para que los planes de semanas distintas no
// choquen en la base.
// `yaPublicados`: temas cuyo post ya salió (no se repiten y su imagen fija
// tampoco se vuelve a usar). `textos`: titular, copy y hashtags nuevos del
// Redactor por tema (Gemini); sin ellos se usa el texto completo de respaldo.
export function crearPlanSemanal(fechaISO = inicioSemana(), { temasGanadores = [], yaPublicados = [], textos = {} } = {}) {
  const trabajos = [];
  let n = 0;
  const elegidos = temasDeLaSemana(fechaISO, temasGanadores, { yaPublicados });
  for (const tema of elegidos) {
    const nuevo = textos[tema.tema] || null;
    const titular = (nuevo && nuevo.titular) || tema.titular;
    const copy = (nuevo && nuevo.copy) || copyDetallado(tema, nSemana(fechaISO));
    const hashtags = (nuevo && nuevo.hashtags) || tema.hashtags;
    // La imagen fija solo sirve con su titular original y si el tema nunca salió.
    const imagenFija = tema.imagen && titular === tema.titular && !yaPublicados.includes(tema.tema) ? tema.imagen : null;
    const base = { semana: fechaISO, tema: tema.tema, hash: hashContenido(tema.tema + "|" + copy) };
    trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "disenador", tipo: "pieza_imagen", estado: imagenFija ? "trabajando" : "en_cola", detalle: titular, ...(imagenFija ? { imagen: imagenFija } : {}), ...base });
    trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "redactor", tipo: "copy", estado: "en_cola", detalle: copy, hashtags, ...(nuevo && nuevo.modelo ? { motorTexto: nuevo.modelo } : {}), ...base });
    trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "seo", tipo: "keyword", estado: "en_cola", detalle: tema.keyword, ...base });
    trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "guardian", tipo: "revision", estado: "en_cola", detalle: "QA de marca, datos y regla sin marcas de contenido generado", ...base });
    // El post pasa a tu aprobación recién cuando aprobaste sus cuatro piezas (avanzarCola).
    trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "publicador", tipo: "publicacion", estado: "en_cola", detalle: "Post de imagen 1080x1350 — Instagram y Facebook", ...base });
  }
  // Historias de la semana: una por tema. Historias le encarga la pieza
  // vertical al Diseñador, el Guardián la revisa y el Publicador la sube.
  for (const tema of elegidos) {
    const baseH = { semana: fechaISO, tema: PREFIJO_HISTORIA + tema.tema, hash: hashContenido("historia|" + fechaISO + "|" + tema.tema) };
    trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "historias", tipo: "encargo_historia", estado: "trabajando", detalle: encargoHistoria(tema), ...baseH });
    trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "disenador", tipo: "pieza_historia", estado: "en_cola", detalle: fraseHistoria(tema), ...baseH });
    trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "guardian", tipo: "revision_historia", estado: "en_cola", detalle: "Revisión de la historia", ...baseH });
    trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "publicador", tipo: "publicacion_historia", estado: "en_cola", detalle: "Historia 1080x1920 — Instagram", ...baseH });
  }
  // Anuncio de la semana: Publicidad le encarga la pieza al Diseñador,
  // el Redactor escribe el texto del anuncio y el Guardián revisa calidad
  // y contexto. Recién ahí Publicidad pide aprobar la campaña (en pausa).
  const ad = temaAnuncio(fechaISO);
  const baseAd = { semana: fechaISO, tema: PREFIJO_ANUNCIO + ad.tema, hash: hashContenido("anuncio|" + fechaISO + "|" + ad.tema) };
  trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "publicidad", tipo: "encargo_anuncio", estado: "trabajando", detalle: encargoAnuncio(ad), ...baseAd });
  trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "disenador", tipo: "pieza_anuncio", estado: "en_cola", detalle: ad.anuncio.titular, ...baseAd });
  trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "redactor", tipo: "copy_anuncio", estado: "en_cola", detalle: ad.anuncio.texto, ...baseAd });
  trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "guardian", tipo: "revision_anuncio", estado: "en_cola", detalle: "Calidad y contexto del anuncio", ...baseAd });
  trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "publicidad", tipo: "campana", estado: "en_cola", detalle: "Campaña de Meta Ads con esta pieza, creada EN PAUSA: activarla o darle presupuesto es decisión tuya", ...baseAd });
  // Trabajos fijos de la semana
  trabajos.push({ id: `${fechaISO}-t${++n}`, agente: "crecimiento", tipo: "recoleccion_prospectos", estado: "trabajando", detalle: "Recolectar negocios de Chile y el extranjero en Google Maps", semana: fechaISO, tema: "Prospección", hash: hashContenido("recoleccion|" + fechaISO) });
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
      { id: "google-maps", nombre: "Google Maps (búsqueda de negocios)", estado: "por_conectar", via: "Google Maps Places API: para que Crecimiento encuentre negocios sin web o con web desactualizada. Se crea en Google Cloud Console con la «Places API (New)» activada." },
      { id: "github", nombre: "GitHub (archivo de imágenes)", estado: "por_conectar", via: "Cada 3 días las imágenes ya publicadas o rechazadas se guardan en el repositorio x0d3x/solvatek-social-agents (rama archivo-imagenes) y se borran de Cloudflare. Pega aquí un token de GitHub con permiso de escribir contenido (Contents: Read and write) en ese repositorio." },
      { id: "gemini", nombre: "Gemini (imágenes y textos)", estado: "por_conectar", via: "Gemini API de Google: para que el Diseñador genere las piezas (también las de los anuncios que encarga Publicidad), Carruseles sus láminas y el Redactor los textos. La API se crea en Google AI Studio y se pega en el campo de la derecha." },
    ],
  };
}

// Deriva el estado visible de cada agente desde la cola.
// --- Prompt de instrucción de cada agente (pestaña Agentes) ---
// Texto base que describe al agente: rol, qué hace, qué aplica, con quién
// trabaja, qué APIs usa y las reglas de la marca. Tus instrucciones se
// guardan aparte (KV "instrucciones:<id>") y se suman a este texto.
export function promptBaseAgente(a, nombres = {}) {
  const lineas = [
    `Eres ${a.nombre}, agente de la oficina de redes sociales de Solvatek (software a medida: ERP/CRM, apps móviles y plataformas web, Chile).`,
    `Rol: ${a.rol}.`,
    `Qué haces: ${a.resumen || a.rol}`,
  ];
  if (a.aplica) lineas.push(`Qué aplicas: ${a.aplica}`);
  if ((a.trabajaCon || []).length) lineas.push("Trabajas con:\n" + a.trabajaCon.map((x) => `- ${nombres[x.id] || x.id}: ${x.para}`).join("\n"));
  if ((a.apis || []).length) lineas.push("APIs que usas:\n" + a.apis.map((x) => `- ${x.id}: ${x.uso}`).join("\n"));
  lineas.push("Reglas de la marca: tuteo y español de Chile; paleta #171310, #FF5C00 y #FFFFFF; nada de promesas falsas ni servicios que Solvatek no presta; nada de lo publicado dice ni muestra que es contenido generado; ningún gasto en anuncios sin aprobación de Carlos.");
  return lineas.join("\n\n");
}

// --- Agentes en pausa (uno por uno) ---
// Un agente pausado no avanza su trabajo. Publicidad además es quien abre
// la cadena del anuncio: en pausa, nada de esa cadena le llega al
// Diseñador, al Redactor ni al Guardián.
export function trabajoDetenido(t, pausados = []) {
  if (!pausados.length) return false;
  if (pausados.includes(t.agente)) return true;
  return pausados.includes("publicidad") && String(t.tema || "").startsWith(PREFIJO_ANUNCIO);
}

export function sincronizarAgentes(estado) {
  const pausados = estado.agentesPausados || [];
  for (const agente of estado.agentes) {
    const mios = estado.trabajos.filter((t) => t.agente === agente.id);
    if (mios.some((t) => t.estado === "trabajando")) agente.estado = "trabajando";
    else if (mios.some((t) => t.estado === "esperando_aprobacion")) agente.estado = "esperando_aprobacion";
    else if (mios.some((t) => t.estado === "bloqueado")) agente.estado = "bloqueado";
    else if (mios.length && mios.every((t) => ["aprobado", "publicado", "rechazado"].includes(t.estado))) agente.estado = "listo";
    else if (mios.length) agente.estado = "en_cola";
    else agente.estado = "sin_tareas";
    agente.tareaActual = (mios.find((t) => t.estado === "trabajando") || mios.find((t) => t.estado === "esperando_aprobacion") || null)?.detalle || null;
    agente.pausado = pausados.includes(agente.id);
    if (agente.pausado) agente.estado = "pausado";
    // Regla B.8: Correo y WhatsApp existen pero están deshabilitados.
    if (agente.deshabilitado) { agente.estado = "deshabilitado"; agente.tareaActual = null; }
    // Trabajos suyos que esperan porque otro agente está en pausa (hoy:
    // la cadena del anuncio cuando Publicidad está pausada). Lo demás sigue.
    const enEspera = agente.pausado ? [] : mios.filter((t) => trabajoDetenido(t, pausados) && !["aprobado", "publicado", "rechazado"].includes(t.estado));
    if (enEspera.length) agente.enEspera = `Publicidad está en pausa: ${enEspera.length} trabajo(s) del anuncio quedan en espera. Sigue trabajando en los posts de redes sociales.`;
    else delete agente.enEspera;
  }
  return estado;
}

// --- Cuándo vuelve a trabajar cada agente (timer del panel) ---
// El Orquestador corre los lunes a las 12:00 UTC (cron de wrangler.toml,
// ~09:00 en Santiago): ahí nace el plan de la semana.
export function proximaRonda(ahora = new Date()) {
  const d = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate(), 12));
  d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7));
  if (d <= ahora) d.setUTCDate(d.getUTCDate() + 7);
  return d;
}

// Agentes que reciben trabajo en el plan semanal (el Orquestador lo arma).
const EN_PLAN = new Set(["orquestador", ...crearPlanSemanal("2026-01-05").map((t) => t.agente)]);

// Por agente: `hasta` (ISO, para la cuenta regresiva) o null, y un texto
// que explica de qué depende. `reintentos`: { idTrabajo: ISO } de piezas
// que fallaron y se reintentan solas.
export function calcularTurnos(estado, { ahora = new Date(), reintentos = {} } = {}) {
  const ronda = proximaRonda(ahora).toISOString();
  for (const a of estado.agentes) {
    const mios = estado.trabajos.filter((t) => t.agente === a.id);
    const con = (e) => mios.filter((t) => t.estado === e);
    const reintento = mios.map((t) => reintentos[t.id]).filter((x) => x && new Date(x) > ahora).sort()[0];
    let v;
    if (estado.inicioFresco) v = { hasta: null, texto: "Vuelve a trabajar cuando presiones Reanudar: ahí nace el plan de la semana." };
    else if (estado.pausado) v = { hasta: null, texto: "En pausa: vuelve a trabajar cuando reanudes el sistema." };
    else if (a.deshabilitado) v = { hasta: null, texto: "Deshabilitado: no lee ni envía nada. Solo se activa por orden expresa de Carlos." };
    else if ((estado.agentesPausados || []).includes(a.id)) v = { hasta: null, texto: a.id === "publicidad"
      ? "Pausado: no encarga anuncios ni envía trabajo al Diseñador, al Redactor ni al Guardián hasta que lo reanudes."
      : "Pausado: no avanza su trabajo hasta que lo reanudes en su detalle." };
    else if (reintento) v = { hasta: reintento, texto: "Reintenta su trabajo (el intento anterior falló; está en Errores)." };
    else if (con("trabajando").length) v = { hasta: null, texto: "Trabajando ahora." };
    else if (con("esperando_aprobacion").length) v = { hasta: null, texto: "Espera tu aprobación: sigue apenas decidas en Aprobaciones." };
    else if (con("en_cola").length) v = { hasta: null, texto: "En cola: empieza cuando termine el paso anterior de la cadena." };
    else if (con("bloqueado").length) v = { hasta: null, texto: "Bloqueado: vuelve cuando se resuelva el motivo (ver sus trabajos)." };
    else if (EN_PLAN.has(a.id)) v = { hasta: ronda, texto: "Próxima ronda: el plan del lunes a las 09:00 (hora de Chile)." };
    else v = { hasta: null, texto: "Sin trabajo programado: todavía no está en el plan semanal." };
    a.vuelve = v;
  }
  return estado;
}

// --- Avance de la cola: lo terminado va a tu aprobación ---
// Ningún trabajo se queda en "trabajando" o "en_cola" si ya está hecho.
// Devuelve solo los trabajos que cambian, con `desde` (estado anterior)
// para que el almacén actualice únicamente si nadie lo cambió antes.
const CADENA = ["pieza_imagen", "copy", "keyword", "revision"];
// Cadena del anuncio: encargo de Publicidad → pieza del Diseñador → texto
// del Redactor → revisión del Guardián; al final, la campaña en pausa.
export const CADENA_ANUNCIO = ["encargo_anuncio", "pieza_anuncio", "copy_anuncio", "revision_anuncio"];
// Cadena de la historia: encargo de Historias → pieza vertical del
// Diseñador → revisión del Guardián; al final, el Publicador la sube.
export const CADENA_HISTORIA = ["encargo_historia", "pieza_historia", "revision_historia"];
const PIEZAS = [...CADENA, ...CADENA_ANUNCIO, ...CADENA_HISTORIA];
const CIERRES = ["publicacion", "campana", "publicacion_historia"];
const REVISIONES = ["revision", "revision_anuncio", "revision_historia"];
const ENCARGOS = ["encargo_anuncio", "encargo_historia"];
const PIEZAS_CON_IMAGEN = ["pieza_imagen", "pieza_anuncio", "pieza_historia"];
export const SIN_GENERADOR = "Bloqueado: el Diseñador necesita un generador de imágenes para crear esta pieza (la API de Gemini en Conectores o el generador FLUX de Cloudflare).";
const FINALES = ["aprobado", "publicado", "rechazado"];
// "IA" en mayúsculas como palabra suelta; el resto sin importar mayúsculas.
const MARCAS_GENERADO = { test: (s) => /\bIA\b/.test(s) || /\b(inteligencia artificial|generad[oa]s? (por|con)|chatgpt|gemini|midjourney|dall-?e)\b/i.test(s) };

// Trabajos que no pueden terminar sin una fuente de datos real conectada.
// Con la API de Google Maps pegada, la prospección deja de estar bloqueada
// y espera la búsqueda (lunes o «Buscar clientes ahora» en Analíticas).
const POR_FUENTE = { recoleccion_prospectos: "mapas", analisis_prospectos: "mapas" };
const SIN_FUENTE = {
  recoleccion_prospectos: "Bloqueado: la búsqueda en Google Maps aún no está activa. Primero pega la API de Google Maps en Conectores.",
  analisis_prospectos: "Bloqueado: espera la lista que recolecta Crecimiento (necesita la API de Google Maps en Conectores).",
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

// Revisión del Guardián para el anuncio: calidad (formato de Meta Ads,
// llamado a la acción, sin promesas falsas) y contexto (que hable del
// servicio que encargó Publicidad).
const PROMESAS_FALSAS = /\b(garantizad[oa]s?|gratis|el mejor|los mejores|n[uú]mero 1)\b|100 ?%/i;
export function revisarAnuncio(piezas, contexto = []) {
  const pieza = piezas.find((t) => t.tipo === "pieza_anuncio");
  const copy = piezas.find((t) => t.tipo === "copy_anuncio");
  const titular = (pieza && pieza.detalle) || "";
  const texto = (copy && copy.detalle) || "";
  const todo = (titular + " " + texto).toLowerCase();
  const chequeos = [
    ["imagen de la pieza", !!(pieza && pieza.imagen)],
    [`titular de ${titular.length} caracteres (máximo 40)`, titular.length > 0 && titular.length <= 40],
    [`texto de ${texto.length} caracteres (máximo 125, lo que Meta muestra sin «ver más»)`, texto.length > 0 && texto.length <= 125],
    ["llamado a escribir por WhatsApp", /whatsapp/i.test(texto)],
    ["habla del servicio encargado", !contexto.length || contexto.some((c) => todo.includes(c.toLowerCase()))],
    ["sin promesas falsas", !PROMESAS_FALSAS.test(titular + " " + texto)],
    ["sin marcas de contenido generado", !MARCAS_GENERADO.test(titular + " " + texto)],
  ];
  const fallas = chequeos.filter(([, ok]) => !ok).map(([n]) => n);
  return { ok: fallas.length === 0, resumen: chequeos.map(([n, ok]) => `${ok ? "✓" : "✗"} ${n}`).join(" · "), fallas };
}
// Revisión del Guardián para la historia: imagen, frase corta y limpia.
export function revisarHistoria(piezas, publicados = []) {
  const pieza = piezas.find((t) => t.tipo === "pieza_historia");
  const frase = (pieza && pieza.detalle) || "";
  const chequeos = [
    ["imagen vertical de la historia", !!(pieza && pieza.imagen)],
    [`frase de ${frase.length} caracteres (máximo ${MAX_FRASE_HISTORIA})`, frase.length > 0 && frase.length <= MAX_FRASE_HISTORIA],
    ["sin promesas falsas", !PROMESAS_FALSAS.test(frase)],
    ["sin marcas de contenido generado", !MARCAS_GENERADO.test(frase)],
    ["no repite una historia ya publicada", !piezas.some((t) => publicados.includes(t.hash))],
  ];
  const fallas = chequeos.filter(([, ok]) => !ok).map(([n]) => n);
  return { ok: fallas.length === 0, resumen: chequeos.map(([n, ok]) => `${ok ? "✓" : "✗"} ${n}`).join(" · "), fallas };
}
const contextoDe = (tema) => ((TEMAS_SEMANALES.find((x) => PREFIJO_ANUNCIO + x.tema === tema) || {}).anuncio || {}).contexto || [];

function hecho(t) {
  if (PIEZAS_CON_IMAGEN.includes(t.tipo)) return !!t.imagen;
  if (["copy", "keyword", "copy_anuncio", ...ENCARGOS].includes(t.tipo)) return !!(t.detalle && t.detalle.trim());
  return false;
}

// `generadorImagen`: hay una API de Gemini lista para que el Diseñador
// cree las piezas de anuncio (la generación misma la hace index.js).
export function avanzarCola(trabajos, publicados = [], { generadorImagen = false, fuentes = {}, pausados = [] } = {}) {
  const cambios = [];
  const cambiar = (t, estado, extra = {}) => cambios.push({ ...t, ...extra, estado, desde: t.estado });
  const pendiente = (t) => t.estado === "trabajando" || t.estado === "en_cola";

  const temas = new Map();
  for (const t of trabajos) if (PIEZAS.includes(t.tipo) || CIERRES.includes(t.tipo)) {
    if (!temas.has(t.tema)) temas.set(t.tema, []);
    temas.get(t.tema).push(t);
  }
  for (const grupo of temas.values()) {
    const post = grupo.find((t) => CIERRES.includes(t.tipo));
    const piezas = grupo.filter((t) => PIEZAS.includes(t.tipo));
    // Si ya decidiste el post completo, sus piezas siguen esa decisión.
    if (post && FINALES.includes(post.estado)) {
      const rechazado = post.estado === "rechazado";
      for (const t of piezas) if (pendiente(t))
        cambiar(t, rechazado ? "rechazado" : "aprobado", rechazado ? { motivoRechazo: "El post de este tema fue rechazado" + (post.motivoRechazo ? ": " + post.motivoRechazo : "") } : {});
      continue;
    }
    if (post && trabajoDetenido(post, pausados) && String(post.tema || "").startsWith(PREFIJO_ANUNCIO)) continue;
    const encargo = piezas.find((t) => ENCARGOS.includes(t.tipo));
    const encargado = !!encargo && (encargo.estado === "aprobado" || hecho(encargo));
    // Regla B.1: lo orgánico no espera aprobación (el Publicador es el
    // inspector final); solo los ADS esperan la aprobación de Carlos.
    const esAnuncio = (post && post.tipo === "campana") || piezas.some((t) => CADENA_ANUNCIO.includes(t.tipo));
    const listo = esAnuncio ? "esperando_aprobacion" : "aprobado";
    for (const t of piezas) {
      if (trabajoDetenido(t, pausados)) continue;
      // Pieza sin imagen (anuncio, o post de un tema sin imagen propia): el
      // Diseñador la genera; la del anuncio espera el encargo de Publicidad.
      // Sin generador queda bloqueada hasta que haya uno.
      if (PIEZAS_CON_IMAGEN.includes(t.tipo) && !hecho(t)) {
        if (t.tipo !== "pieza_imagen" && !encargado) continue;
        if (!generadorImagen && t.estado !== "bloqueado" && pendiente(t)) cambiar(t, "bloqueado", { motivoRechazo: SIN_GENERADOR });
        else if (generadorImagen && (t.estado === "en_cola" || (t.estado === "bloqueado" && t.motivoRechazo === SIN_GENERADOR))) cambiar(t, "trabajando", { motivoRechazo: undefined });
        continue;
      }
      if (!pendiente(t)) continue;
      // El encargo de Publicidad no necesita tu aprobación: es una orden
      // interna al Diseñador. Lo que apruebas es el anuncio terminado.
      if (ENCARGOS.includes(t.tipo)) { if (hecho(t)) cambiar(t, "aprobado"); continue; }
      if (REVISIONES.includes(t.tipo)) {
        const listas = piezas.filter((x) => !REVISIONES.includes(x.tipo)).every((x) => hecho(x) || FINALES.includes(x.estado) || x.estado === "esperando_aprobacion");
        if (!listas) continue;
        const qa = t.tipo === "revision_anuncio" ? revisarAnuncio(piezas, contextoDe(t.tema)) : t.tipo === "revision_historia" ? revisarHistoria(piezas, publicados) : revisarTema(piezas, publicados);
        if (qa.ok) cambiar(t, listo, { detalle: "QA de marca y datos: " + qa.resumen });
        else cambiar(t, "bloqueado", { detalle: "QA de marca y datos: " + qa.resumen, motivoRechazo: "Bloqueado por el Guardián: " + qa.fallas.join(", ") });
      } else if (hecho(t)) cambiar(t, listo, { motivoRechazo: undefined });
    }
    // Lo orgánico pasa solo al Publicador cuando sus piezas están listas
    // (en esta misma vuelta o antes); la campaña va a tu aprobación.
    const listas = piezas.length && piezas.every((t) => t.estado === "aprobado" || cambios.some((c) => c.id === t.id && c.estado === "aprobado"));
    if (post && pendiente(post) && !trabajoDetenido(post, pausados) && listas) cambiar(post, esAnuncio ? "esperando_aprobacion" : "aprobado");
  }
  for (const t of trabajos) {
    if (!SIN_FUENTE[t.tipo] || trabajoDetenido(t, pausados)) continue;
    const lista = POR_FUENTE[t.tipo] && fuentes[POR_FUENTE[t.tipo]];
    if (!lista && pendiente(t)) cambiar(t, "bloqueado", { motivoRechazo: SIN_FUENTE[t.tipo] });
    else if (lista && t.estado === "bloqueado" && t.motivoRechazo === SIN_FUENTE[t.tipo]) cambiar(t, "en_cola", { motivoRechazo: undefined });
  }
  return cambios;
}

// Aprobar: solo trabajos en esperando_aprobacion. Al aprobar una
// publicación, pasa a "aprobado" y su hash entra a publicados al publicar.
export function aprobar(estado, trabajoId) {
  const t = estado.trabajos.find((x) => x.id === trabajoId);
  if (!t) return { ok: false, error: "trabajo no encontrado" };
  if (t.estado !== "esperando_aprobacion") return { ok: false, error: `no se puede aprobar en estado ${t.estado}` };
  // Un post aprobado queda «aprobado»: el Publicador lo sube a Instagram y
  // Facebook en su ventana horaria y recién ahí pasa a «publicado».
  if (t.tipo === "publicacion" && estado.publicados.includes(t.hash)) return { ok: false, error: "duplicado: ese contenido ya fue publicado" };
  t.estado = "aprobado";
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
