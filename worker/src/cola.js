// Lógica pura del sistema: agentes, cola de trabajos, aprobaciones,
// anti-duplicados y analítica de Ads. Sin dependencias: corre igual en
// Cloudflare Workers, en Node (servidor local) y en los tests.

export const AGENTES = [
  { id: "orquestador", nombre: "Orquestador", zona: "Central", rol: "Planifica la semana, reparte tareas y pide aprobación" },
  { id: "disenador", nombre: "Diseñador", zona: "Diseño", rol: "Genera las piezas de imagen con la identidad de marca" },
  { id: "redactor", nombre: "Redactor", zona: "Contenido", rol: "Copys, títulos y hashtags" },
  { id: "seo", nombre: "SEO", zona: "Contenido", rol: "Keywords y descubribilidad" },
  { id: "publicador", nombre: "Publicador", zona: "Publicación", rol: "Cola y publicación vía API oficial de Meta" },
  { id: "crecimiento", nombre: "Crecimiento", zona: "Ventas", rol: "Cuentas objetivo y tandas de interacción" },
  { id: "prospector", nombre: "Prospector", zona: "Ventas", rol: "Pymes sin web, puntuadas, con pitch listo" },
  { id: "atencion", nombre: "Atención", zona: "Ventas", rol: "Clasifica consultas y DMs, deriva a WhatsApp" },
  { id: "casos-de-exito", nombre: "Casos de éxito", zona: "Ventas", rol: "Trabajos entregados convertidos en prueba social" },
  { id: "metricas", nombre: "Métricas", zona: "Datos", rol: "Insights, ranking e informe semanal" },
  { id: "analista-ads", nombre: "Analista de Ads", zona: "Datos", rol: "Costo–beneficio de Meta Ads" },
  { id: "publicidad", nombre: "Publicidad", zona: "Ads", rol: "Campañas de Meta Ads creadas en pausa" },
  { id: "guardian", nombre: "Guardián", zona: "Datos", rol: "QA final de marca y de datos" },
];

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

// El Orquestador crea el plan: por cada tema, trabajos encadenados
// Diseñador -> Redactor -> SEO -> Guardián -> (aprobación) -> Publicador.
export function crearPlanSemanal(fechaISO = new Date().toISOString().slice(0, 10)) {
  const trabajos = [];
  let n = 0;
  for (const tema of TEMAS_SEMANALES) {
    const base = { semana: fechaISO, tema: tema.tema, hash: hashContenido(tema.tema + "|" + tema.copy) };
    trabajos.push({ id: `t${++n}`, agente: "disenador", tipo: "pieza_imagen", estado: "trabajando", detalle: tema.titular, imagen: tema.imagen, ...base });
    trabajos.push({ id: `t${++n}`, agente: "redactor", tipo: "copy", estado: "en_cola", detalle: tema.copy, hashtags: tema.hashtags, ...base });
    trabajos.push({ id: `t${++n}`, agente: "seo", tipo: "keyword", estado: "en_cola", detalle: tema.keyword, ...base });
    trabajos.push({ id: `t${++n}`, agente: "guardian", tipo: "revision", estado: "en_cola", detalle: "QA de marca, datos y regla sin marcas de IA", ...base });
    trabajos.push({ id: `t${++n}`, agente: "publicador", tipo: "publicacion", estado: "esperando_aprobacion", detalle: "Post de imagen 1080x1350 — Instagram y Facebook", ...base });
  }
  // Trabajos fijos de la semana
  trabajos.push({ id: `t${++n}`, agente: "prospector", tipo: "lista_prospectos", estado: "trabajando", detalle: "Nueva tanda de pymes sin web en Chile y el extranjero (datos públicos)", semana: fechaISO, tema: "Prospección", hash: hashContenido("prospeccion|" + fechaISO) });
  trabajos.push({ id: `t${++n}`, agente: "metricas", tipo: "informe_semanal", estado: "en_cola", detalle: "Informe semanal: alcance, seguidores y mejores posts", semana: fechaISO, tema: "Informe", hash: hashContenido("informe|" + fechaISO) });
  trabajos.push({ id: `t${++n}`, agente: "analista-ads", tipo: "informe_ads", estado: "en_cola", detalle: "Costo–beneficio de Ads: CPL, CPA, ROAS y semáforo", semana: fechaISO, tema: "Ads", hash: hashContenido("ads|" + fechaISO) });
  return trabajos;
}

export function estadoInicial(fechaISO) {
  return {
    marca: "Solvatek",
    semana: fechaISO || new Date().toISOString().slice(0, 10),
    agentes: AGENTES.map((a) => ({ ...a, estado: "sin_tareas" })),
    trabajos: crearPlanSemanal(fechaISO),
    pausado: false,
    publicados: [], // hashes ya publicados (anti-duplicados)
    conectores: [
      { id: "instagram", nombre: "Instagram (@solvatek.cl)", estado: "conectado", via: "Meta Graph API" },
      { id: "facebook", nombre: "Facebook (Solvatek.cl)", estado: "conectado", via: "Meta Graph API" },
      { id: "meta-ads", nombre: "Meta Ads", estado: "conectado", via: "Meta Marketing API" },
      { id: "gmail", nombre: "Gmail", estado: "conectado", via: "Gmail API (avisos e informe)" },
      { id: "gemini", nombre: "Gemini (imagen y texto)", estado: "pendiente_secreto", via: "Gemini API — guardar la clave como secreto del proyecto" },
      { id: "calendar", nombre: "Google Calendar", estado: "por_conectar", via: "Calendar API" },
      { id: "ideogram", nombre: "Ideogram (piezas con texto)", estado: "por_conectar", via: "Ideogram API" },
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
    else if (mios.length && mios.every((t) => ["aprobado", "publicado"].includes(t.estado))) agente.estado = "listo";
    else if (mios.length) agente.estado = "en_cola";
    else agente.estado = "sin_tareas";
    agente.tareaActual = (mios.find((t) => t.estado === "trabajando") || mios.find((t) => t.estado === "esperando_aprobacion") || null)?.detalle || null;
  }
  return estado;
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
