// Prospector: busca negocios en Google Maps (Places API New), evalúa su
// sitio web y arma la ficha con la oferta de Solvatek para cada uno.
// Viene de la versión que estaba en producción (2026-12-04).

export const RUBROS_PROSPECCION = [
  "Restaurantes",
  "Hoteles y hospedaje",
  "Tiendas",
  "Clínicas dentales",
  "Talleres mecánicos",
  "Peluquerías",
  "Ferreterías",
  "Veterinarias"
];
export const ZONAS_PROSPECCION = {
  concon: ["Concón"],
  santiagoSectores: [
    "Santiago Centro",
    "Providencia",
    "Ñuñoa",
    "Las Condes",
    "Vitacura",
    "La Florida",
    "Puente Alto",
    "Maipú",
    "Pudahuel",
    "Quilicura",
    "Huechuraba",
    "San Miguel",
    "La Cisterna",
    "Recoleta",
    "Independencia",
    "Estación Central",
    "Peñalolén",
    "La Reina",
    "Colina",
    "San Bernardo"
  ],
  sectoresSantiagoPorSemana: 2
};
export function consultasDeLaSemana(fechaISO = (new Date()).toISOString().slice(0, 10)) {
  const consultas = [];
  for (const zona of ZONAS_PROSPECCION.concon) {
    for (const rubro of RUBROS_PROSPECCION) {
      consultas.push({ rubro, consulta: `${rubro.toLowerCase()} en ${zona} Chile`, zona });
    }
  }
  const sectores = ZONAS_PROSPECCION.santiagoSectores;
  const porSemana = ZONAS_PROSPECCION.sectoresSantiagoPorSemana;
  const nSemana = Math.floor(Date.parse(fechaISO + "T00:00:00Z") / 6048e5);
  const inicio = (nSemana * porSemana % sectores.length + sectores.length) % sectores.length;
  for (let i = 0; i < porSemana; i++) {
    const sector = sectores[(inicio + i) % sectores.length];
    for (const rubro of RUBROS_PROSPECCION) {
      consultas.push({ rubro, consulta: `${rubro.toLowerCase()} en ${sector}, Santiago Chile`, zona: `Santiago · ${sector}` });
    }
  }
  return consultas;
}
export const PALABRAS_GESTION = [
  "tienda",
  "almacen",
  "minimarket",
  "ferreteria",
  "distribuidora",
  "taller",
  "clinica",
  "veterinaria",
  "peluqueria",
  "gimnasio",
  "restaurant",
  "hotel",
  "hostal",
  "farmacia",
  "libreria",
  "muebleria"
];
export const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export function esCandidatoGestion(rubro, nombre) {
  const texto = norm(`${rubro} ${nombre}`);
  return PALABRAS_GESTION.some((p) => texto.includes(p));
}
export async function buscarEnPlaces({ clave, consulta, rubro, fetchFn, limite = 10 }) {
  const r = await fetchFn("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Goog-Api-Key": clave,
      "X-Goog-FieldMask": [
        "places.id",
        "places.displayName",
        "places.formattedAddress",
        "places.internationalPhoneNumber",
        "places.nationalPhoneNumber",
        "places.websiteUri",
        "places.rating",
        "places.userRatingCount",
        "places.businessStatus"
      ].join(",")
    },
    body: JSON.stringify({ textQuery: consulta, maxResultCount: limite, languageCode: "es", regionCode: "CL" }),
    signal: AbortSignal.timeout(2e4)
  });
  if (!r.ok) throw new Error(`Places API respondió HTTP ${r.status} para «${consulta}»`);
  const d = await r.json();
  return (d.places || []).filter((p) => !p.businessStatus || p.businessStatus === "OPERATIONAL").map((p) => ({
    placeId: p.id,
    nombre: p.displayName && p.displayName.text || "",
    rubro: rubro || "",
    direccion: p.formattedAddress || "",
    telefono: p.internationalPhoneNumber || p.nationalPhoneNumber || "",
    sitioWeb: p.websiteUri || "",
    rating: p.rating ?? null,
    resenas: p.userRatingCount ?? null,
    fuente: "Google Maps (Places API)"
  }));
}
export function evaluarSitioWeb({ sitioWeb, html, cargaOk, anioActual }) {
  if (!sitioWeb) {
    return { estadoWeb: "sin_web", senales: ["el negocio no tiene sitio web publicado en Google"] };
  }
  if (!cargaOk || !html) {
    return { estadoWeb: "caido", senales: ["el sitio web no respondió al visitarlo"] };
  }
  const senales = [];
  if (!/^https:\/\//i.test(sitioWeb)) senales.push("el sitio no usa HTTPS (conexión segura)");
  if (!/<meta[^>]+name=["']viewport["']/i.test(html)) senales.push("el sitio no se adapta a celulares (sin meta viewport)");
  const anios = [...html.matchAll(/(?:©|&copy;|copyright)\s*(20\d{2})/gi)].map((m) => Number(m[1]));
  if (anios.length) {
    const ultimo = Math.max(...anios);
    if (ultimo <= anioActual - 3) senales.push(`el pie del sitio sigue en ${ultimo}: lleva años sin actualizarse`);
  }
  if (senales.length) return { estadoWeb: "desactualizada", senales };
  return { estadoWeb: "vigente", senales: ["el sitio carga, es seguro y se adapta a celulares"] };
}
export function ofertaPara(ficha) {
  const gestion = esCandidatoGestion(ficha.rubro, ficha.nombre);
  const nombre = ficha.nombre || "este negocio";
  switch (ficha.estadoWeb) {
    case "sin_web":
      return gestion ? {
        oferta: "web_y_gestion",
        ofertaTexto: "Web nueva + software de gestión",
        beneficio: `${nombre} hoy no aparece con sitio propio cuando lo buscan en Google: una web con WhatsApp a un toque le trae cotizaciones directas, y un sistema de gestión a medida le ordena inventario, ventas y clientes en un solo lugar.`
      } : {
        oferta: "web_nueva",
        ofertaTexto: "Web nueva",
        beneficio: `${nombre} no tiene sitio web: sus clientes solo lo encuentran de paso. Una web a medida, rápida y con WhatsApp le convierte esas búsquedas de Google en cotizaciones.`
      };
    case "caido":
      return {
        oferta: "mejorar_web",
        ofertaTexto: "Rehacer su web (hoy caída)",
        beneficio: `El sitio de ${nombre} no responde: cada cliente que llega desde Google se va a la competencia. Una web nueva, rápida y con respaldo le devuelve ese flujo.`
      };
    case "desactualizada":
      return gestion ? {
        oferta: "web_y_gestion",
        ofertaTexto: "Renovar su web + software de gestión",
        beneficio: `La web de ${nombre} quedó atrás (${(ficha.senalesWeb || []).join("; ")}). Renovarla le devuelve clientes desde Google, y un sistema de gestión a medida le ordena la operación diaria.`
      } : {
        oferta: "mejorar_web",
        ofertaTexto: "Renovar su web",
        beneficio: `La web de ${nombre} quedó atrás (${(ficha.senalesWeb || []).join("; ")}). Una renovación con diseño actual, carga rápida y WhatsApp visible le devuelve consultas.`
      };
    default:
      return gestion ? {
        oferta: "software_gestion",
        ofertaTexto: "Software de gestión (ERP/CRM/inventario/agenda)",
        beneficio: `${nombre} ya tiene una web al día; su salto está en la operación: un sistema de gestión a medida (inventario, agenda, clientes y facturación en un solo lugar) le ahorra horas de planillas y errores.`
      } : {
        oferta: "mejorar_web",
        ofertaTexto: "Mejoras web y posicionamiento",
        beneficio: `${nombre} tiene su web vigente; se le puede ofrecer posicionamiento en Google y mejoras de conversión (WhatsApp visible, carga más rápida) para que esa web traiga más clientes.`
      };
  }
}
export const CORREOS_BASURA = ["example.", ".png", ".jpg", ".jpeg", ".gif", ".svg", "sentry", "wixpress", "schema.org", "w3.org"];
export function extraerContacto(html) {
  const texto = String(html || "");
  const correos = new Set();
  for (const m of texto.matchAll(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g)) {
    const c = m[0].toLowerCase();
    if (!CORREOS_BASURA.some((b) => c.includes(b))) correos.add(c);
  }
  let telefonoWeb = "";
  const tel = texto.replace(/&nbsp;|&#160;/g, " ").match(/\+?56[\s.\-]?\(?\d\)?[\s.\-]?\d{4}[\s.\-]?\d{4}/);
  if (tel) telefonoWeb = tel[0].replace(/\s+/g, " ").trim();
  let instagram = "";
  const ig = texto.match(/instagram\.com\/([A-Za-z0-9._]{2,30})/i);
  if (ig && !["p", "reel", "reels", "stories", "explore"].includes(ig[1].toLowerCase())) instagram = ig[1];
  return { correo: [...correos][0] || "", telefonoWeb, instagram };
}
export async function enriquecerProspecto(base, { fetchFn, ahora = new Date() }) {
  const ficha = {
    ...base,
    correo: "",
    telefonoWeb: "",
    instagram: "",
    estadoWeb: "no_verificado",
    senalesWeb: [],
    oferta: "",
    ofertaTexto: "",
    beneficio: ""
  };
  if (base.sitioWeb) {
    let html = "";
    let cargaOk = false;
    try {
      const r = await fetchFn(base.sitioWeb, { signal: AbortSignal.timeout(12e3), redirect: "follow" });
      cargaOk = r.ok;
      if (r.ok) html = await r.text();
    } catch {
      cargaOk = false;
    }
    const ev = evaluarSitioWeb({ sitioWeb: base.sitioWeb, html, cargaOk, anioActual: ahora.getFullYear() });
    ficha.estadoWeb = ev.estadoWeb;
    ficha.senalesWeb = ev.senales;
    if (html) {
      const c = extraerContacto(html);
      ficha.correo = c.correo;
      ficha.telefonoWeb = c.telefonoWeb;
      ficha.instagram = c.instagram;
      ficha.fuenteContacto = c.correo || c.instagram ? "web pública del negocio" : ficha.fuente;
    }
  } else {
    const ev = evaluarSitioWeb({ sitioWeb: "", html: "", cargaOk: false, anioActual: ahora.getFullYear() });
    ficha.estadoWeb = ev.estadoWeb;
    ficha.senalesWeb = ev.senales;
  }
  const of = ofertaPara(ficha);
  ficha.oferta = of.oferta;
  ficha.ofertaTexto = of.ofertaTexto;
  ficha.beneficio = of.beneficio;
  ficha.telefonoContacto = ficha.telefonoWeb || ficha.telefono || "";
  return ficha;
}
export async function buscarProspectos({ clave, fetchFn, consultas = null, fechaISO, limitePorConsulta = 5, presupuestoFetches = 45, ahora = new Date() }) {
  const listaConsultas = consultas || consultasDeLaSemana(fechaISO || ahora.toISOString().slice(0, 10));
  let usados = 0;
  const fetchConPresupuesto = __name(async (...args) => {
    if (usados >= presupuestoFetches) throw new Error("presupuesto de fetches agotado");
    usados++;
    return fetchFn(...args);
  }, "fetchConPresupuesto");
  const vistos = new Set();
  const fichas = [];
  for (const q of listaConsultas) {
    let resultados;
    try {
      resultados = await buscarEnPlaces({ clave, consulta: q.consulta, rubro: q.rubro, fetchFn: fetchConPresupuesto, limite: limitePorConsulta });
    } catch {
      break;
    }
    for (const r of resultados) {
      if (r.placeId && vistos.has(r.placeId)) continue;
      if (r.placeId) vistos.add(r.placeId);
      if (usados >= presupuestoFetches) return fichas;
      const ficha = await enriquecerProspecto(r, { fetchFn: fetchConPresupuesto, ahora });
      ficha.zona = q.zona || "";
      ficha.captadoEn = ahora.toISOString();
      fichas.push(ficha);
    }
  }
  return fichas;
}

// --- Seguimiento de prospectos (CRM) y lista para seguir a mano ---
export const ESTADOS_CRM = ["nuevo", "contactado", "respondio", "reunion", "descartado"];
export function fijarEstadoProspecto(prospectos, placeId, nuevoEstado, ahora = new Date()) {
  const p = (prospectos || []).find((x) => x.placeId === placeId);
  if (!p) return { ok: false, error: "prospecto no encontrado" };
  if (!ESTADOS_CRM.includes(nuevoEstado)) return { ok: false, error: `estado CRM inválido: ${nuevoEstado}` };
  p.estadoCRM = nuevoEstado;
  p.estadoCRMFecha = ahora.toISOString();
  return { ok: true, prospecto: p };
}
// «Contactado» hace 3 días o más sin respuesta.
export function seguimientosPendientes(prospectos, ahora = new Date()) {
  const tresDias = 3 * 24 * 3600 * 1e3;
  return (prospectos || [])
    .filter((p) => p.estadoCRM === "contactado" && p.estadoCRMFecha && ahora.getTime() - Date.parse(p.estadoCRMFecha) >= tresDias)
    .map((p) => ({ placeId: p.placeId, nombre: p.nombre, diasSinRespuesta: Math.floor((ahora.getTime() - Date.parse(p.estadoCRMFecha)) / 864e5) }));
}
// La API oficial no permite seguir cuentas: esta lista se sigue a mano, en tandas.
export const REGLAS_CRECIMIENTO = { techoDiario: 50, ritmoPorHora: 10, porTanda: 10, unfollowSistematico: false };
export function construirListaSeguir(prospectos = []) {
  const vistos = new Set();
  const lista = [];
  for (const p of prospectos) {
    const cuenta = String(p.instagram || "").replace(/^@/, "").trim();
    if (!cuenta || vistos.has(cuenta.toLowerCase())) continue;
    vistos.add(cuenta.toLowerCase());
    lista.push({ cuenta, rubro: p.rubro || "", motivo: `Prospecto: ${p.nombre || cuenta} — se le ofrece ${p.ofertaTexto || "los servicios de Solvatek"}`, enlace: `https://www.instagram.com/${encodeURIComponent(cuenta)}/` });
  }
  return lista;
}
// Al guardar una nueva búsqueda se conserva el estado CRM de los ya conocidos.
export function fusionarProspectos(anteriores = [], fichas = []) {
  const previos = new Map(anteriores.map((p) => [p.placeId, p]));
  for (const f of fichas) {
    const viejo = previos.get(f.placeId);
    f.estadoCRM = (viejo && viejo.estadoCRM) || "nuevo";
    f.estadoCRMFecha = (viejo && viejo.estadoCRMFecha) || f.captadoEn;
    if (viejo && viejo.captadoEn) f.captadoEn = viejo.captadoEn;
  }
  return fichas;
}
