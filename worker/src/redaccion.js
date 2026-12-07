// Redactor: textos más completos para los posts, escritos con Gemini Pro
// cuando hay API en Conectores (con respaldo propio si no responde), y el
// filtro «humano» que limpia cualquier rastro de texto de IA antes de que
// algo salga a internet (regla A.4: lo publicado no dice ni muestra que
// es contenido generado).

import { FRASES_PROHIBIDAS, MARCAS_GENERADO_PUB, SERVICIOS_NO_OFRECIDOS, norm } from "./publicacion.js";

export const WHATSAPP = "+56 9 2065 6862";
export const MAX_TITULAR = 70; // va dentro de la imagen: corto y legible
export const MIN_COPY = 350;
export const MAX_COPY = 1800; // Instagram corta a 2200 con hashtags

// --- Filtro «humano» ---
// Frases que delatan un texto escrito por IA, o que lo dicen directamente.
const META_IA = [
  /\(?\s*(?:texto|imagen|contenido|post|publicaci[oó]n)?\s*(?:generad[oa]s?|cread[oa]s?|hech[oa]s?|escrit[oa]s?|redactad[oa]s?)\s+(?:con|por|usando|mediante)\s+(?:una\s+)?(?:la\s+)?(?:IA|AI|inteligencia artificial|chat ?gpt|gemini|openai|claude|copilot|midjourney|dall[-·]?e)\b\s*\)?\.?/gi,
  /\bcomo (?:un )?(?:modelo de lenguaje|asistente(?: virtual| de IA)?|IA|inteligencia artificial)\b[^.!?\n]*[.!?]?/gi,
  /\b(?:aqu[ií] tienes|claro,? aqu[ií] (?:tienes|va)|por supuesto,? aqu[ií])\b[^:\n]*:?\s*/gi,
  /\b(?:espero que (?:te )?(?:sirva|ayude)|no dudes en (?:pedirme|consultarme))\b[^.!?\n]*[.!?]?/gi,
];
// Muletillas típicas de IA: se quitan (y la frase sigue) o se cambian por algo natural.
const MULETILLAS = [
  [/\ben (?:el mundo|el panorama|el entorno|la era) (?:actual|digital|de hoy|empresarial actual)(?: de hoy)?,?\s*/gi, ""],
  [/\ben el (?:vertiginoso|competitivo|din[aá]mico) mundo (?:de (?:hoy|los negocios)|actual|digital),?\s*/gi, ""],
  [/\ben un mundo cada vez m[aá]s (?:digital|conectado|competitivo),?\s*/gi, ""],
  [/\bhoy en d[ií]a,? m[aá]s que nunca,?\s*/gi, "hoy "],
  [/\b(?:es importante|vale la pena) (?:destacar|mencionar|recordar|se[nñ]alar) que\s*/gi, ""],
  [/\bcabe (?:destacar|mencionar|se[nñ]alar) que\s*/gi, ""],
  [/\b(?:en resumen|en conclusi[oó]n|en definitiva|para concluir),\s*/gi, ""],
  [/\bsin (?:lugar a dudas|duda alguna),\s*/gi, ""],
  [/\bsum[eé]rgete en\b/gi, "conoce"],
  [/\bdesbloquea(?:r)? (?:todo )?el potencial de\b/gi, "saca más provecho a"],
  [/\b(?:lleva|llevar|llevando) tu (negocio|empresa|marca|pyme) al (?:siguiente|pr[oó]ximo) nivel\b/gi, "haz crecer tu $1"],
  [/\bal siguiente nivel\b/gi, "más lejos"],
  [/\bun antes y un despu[eé]s\b/gi, "un cambio real"],
  [/\b(?:descubre|descubrir) c[oó]mo\b/gi, "mira cómo"],
  [/\bfascinante mundo de\b/gi, "mundo de"],
];
const HASHTAGS_IA = /^(?:ia|ai|inteligenciaartificial|artificialintelligence|chatgpt|gemini|openai|claude|generativeai|genai|iagenerativa|aiart|aigenerated|midjourney|dalle|machinelearning|madewithai|hechoconia)$/i;
const INVISIBLES = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;

const mayusculaInicial = (s) => s.replace(/(^|[.!?¡¿]\s+|\n\s*)([a-záéíóúñ])/g, (_, a, b) => a + b.toUpperCase());

// Limpia un texto antes de publicarlo: quita menciones de IA, muletillas,
// rayas largas, marcas de formato y caracteres invisibles.
export function filtroHumano(texto) {
  let s = String(texto || "").replace(INVISIBLES, "").replace(/\r\n?/g, "\n");
  for (const re of META_IA) s = s.replace(re, " ");
  // Si la muletilla empezaba con mayúscula, el reemplazo también.
  for (const [re, por] of MULETILLAS) s = s.replace(re, (m, ...g) => {
    const r = por.replace(/\$(\d)/g, (_, i) => g[Number(i) - 1] || "");
    return /^[A-ZÁÉÍÓÚÑ]/.test(m) && r ? r[0].toUpperCase() + r.slice(1) : r;
  });
  // Hashtags de IA dentro del texto.
  s = s.replace(/#([\p{L}\p{N}_]+)/gu, (m, tag) => (HASHTAGS_IA.test(tag) ? "" : m));
  // Formato de chat que Instagram no muestra: **negrita**, títulos #, viñetas «- » o «* ».
  s = s.replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1").replace(/^#{1,6}\s+/gm, "").replace(/^[ \t]*[-*•][ \t]+/gm, "▪️ ");
  // Rayas largas (muy típicas de texto de IA): coma o punto, según el caso.
  s = s.replace(/\s*[—–]\s*$/gm, ".").replace(/\s+[—–]\s+/g, ", ").replace(/[—–]/g, ", ");
  // Comillas que envuelven todo el texto.
  s = s.trim().replace(/^["«“](.*)["»”]$/s, "$1");
  // Espacios y puntuación.
  s = s.replace(/[ \t]+/g, " ").replace(/ +([,.;:!?])/g, "$1").replace(/,\s*,/g, ",").replace(/([.!?])\s*,/g, "$1").replace(/^[ ,]+/gm, "").replace(/ +\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  return mayusculaInicial(s.trim());
}
export function filtrarHashtags(tags = []) {
  const vistos = new Set();
  const out = [];
  for (const h of tags) {
    const t = String(h || "").replace(/^#/, "").replace(/[^\p{L}\p{N}_]/gu, "");
    if (!t || HASHTAGS_IA.test(t) || vistos.has(t.toLowerCase())) continue;
    vistos.add(t.toLowerCase());
    out.push(t);
  }
  return out;
}
// ¿Queda algún rastro de IA? (lo usan los tests y la validación de textos)
export function tieneMarcasIA(texto) {
  const s = String(texto || "");
  if (/\bIA\b/.test(s) || /[\u200B-\u200D\u2060\uFEFF\u00AD]/.test(s)) return true;
  const n = norm(s);
  return MARCAS_GENERADO_PUB.some((f) => n.includes(norm(f))) || /\b(gemini|openai|modelo de lenguaje)\b/.test(n);
}

// --- Texto de respaldo (sin Gemini): más completo que la frase del plan ---
// Tres puntos concretos por tema, escritos a mano para cada servicio.
export const PUNTOS_TEMA = {
  "Páginas web que venden": ["Botón de WhatsApp a un toque en cada página", "Carga rápida en el celular, que es donde te buscan", "Formulario y ficha de Google conectados para que el contacto te llegue directo"],
  "Sistema de gestión para tu empresa": ["Inventario al día, sin contar cajas a mano", "Facturas y gastos ordenados en un solo lugar", "Reportes claros para decidir con números y no a ojo"],
  "Que te encuentren en Google": ["Ficha de Google completa, con fotos, horario y reseñas", "Una web rápida que Google prefiere mostrar", "Contenido que responde lo que tus clientes buscan"],
  "Tu tienda online vendiendo 24/7": ["Catálogo con stock real y precios al día", "Pagos en línea y despacho coordinado", "Pedidos que llegan ordenados, no perdidos en el chat"],
  "Atención por WhatsApp sin perder mensajes": ["Respuestas rápidas a las preguntas de siempre", "Pedidos y cotizaciones que quedan registrados", "Recordatorios de seguimiento para no dejar a nadie esperando"],
  "Una app para tu negocio": ["Reservas y pedidos desde el teléfono del cliente", "Avisos directos cuando tienes novedades", "Funciona en Android y iPhone, pensada para tu rubro"],
  "Tu web rápida y segura, sin caídas": ["Respaldos automáticos para no perder nada", "Certificado de seguridad y actualizaciones al día", "Monitoreo para enterarnos antes que tus clientes si algo falla"],
  "Deja de perder clientes por no responder": ["Cada contacto con su historial y su próxima acción", "Cotizaciones con seguimiento, sin planillas eternas", "Avisos cuando un interesado lleva días sin respuesta"],
  "Vende fuera de Chile con tu web": ["Web preparada para clientes de otros países", "Posicionamiento para búsquedas fuera de Chile", "Contacto directo por WhatsApp o correo, sin intermediarios"],
  "La programación dejó de ser solo para programadores": ["Un programa que sigue tu forma de trabajar, no al revés", "Menos planillas sueltas y menos copiar y pegar", "Crece contigo: se le suman funciones cuando las necesitas"],
  "Dinero hoy con tecnología: vende sin vitrina": ["Tienda online con pagos y WhatsApp integrados", "Vendes mientras atiendes otras cosas", "Sin arriendo de local ni horario de cierre"],
  "Lo que la tecnología le ahorra a una empresa": ["Pedidos que se ingresan solos, sin digitar dos veces", "Inventario que se cuadra en tiempo real", "Avisos de vencimientos antes de que sean un problema"],
  "El costo de no actualizarse": ["Responder en minutos y no al día siguiente", "Aparecer en Google cuando te buscan", "Dejar el papel y las planillas que se pierden"],
  "Automatiza lo repetitivo": ["Confirmaciones y recordatorios que salen solos", "Registros y reportes sin trabajo manual", "Tu equipo libre para vender y atender bien"],
  "Inventario sin sorpresas": ["Alertas de quiebre de stock antes de que pase", "Control de vencimientos por producto", "Compras sin duplicar, con datos a la vista desde el celular"],
};
const CIERRES = [
  `¿Te gustaría verlo aplicado a tu negocio? Escríbenos por WhatsApp al ${WHATSAPP} o entra a solvatek.cl y lo conversamos.`,
  `Cuéntanos cómo trabajas hoy y te mostramos qué se puede ordenar. WhatsApp ${WHATSAPP} · solvatek.cl`,
  `Si te hace sentido, conversemos. Te respondemos por WhatsApp al ${WHATSAPP} o desde solvatek.cl.`,
];
export function copyDetallado(tema, variante = 0) {
  const puntos = PUNTOS_TEMA[tema.tema] || [];
  const partes = [String(tema.copy || "").trim()];
  if (puntos.length) partes.push("Lo que cambia en tu día a día:\n" + puntos.map((p) => "▪️ " + p).join("\n"));
  partes.push("Lo hacemos a medida para pymes de Concón, Santiago y todo Chile: primero entendemos tu negocio y después programamos.");
  partes.push(CIERRES[((variante % CIERRES.length) + CIERRES.length) % CIERRES.length]);
  return filtroHumano(partes.join("\n\n"));
}

// --- Redacción con Gemini ---
// Elige el mejor modelo de texto «Pro» de la cuenta (el de versión más
// alta; a igual versión, el estable antes que el preview). Respaldo: Flash.
export const MODELO_TEXTO_RESPALDO = "gemini-2.5-pro";
const NO_TEXTO = /image|tts|live|audio|embed|vision|robotics|computer|veo|imagen|native|aqa|learnlm|gemma/i;
const versionDe = (n) => Number((String(n).match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
export async function elegirModeloTexto(clave, { fetchFn = fetch } = {}) {
  try {
    const r = await fetchFn("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": clave }, signal: AbortSignal.timeout(15000) });
    const d = await r.json().catch(() => ({}));
    const nombres = (d.models || [])
      .filter((m) => (!m.supportedGenerationMethods || m.supportedGenerationMethods.includes("generateContent")))
      .map((m) => String(m.name || "").replace(/^models\//, ""))
      .filter((n) => /^gemini-/.test(n) && !NO_TEXTO.test(n));
    const puntaje = (n) => versionDe(n) * 10 + (/-pro/.test(n) ? 5 : /flash(?!-lite)/.test(n) ? 2 : 0) - (/preview|exp/.test(n) ? 0.5 : 0) - (/latest/.test(n) ? 0.2 : 0);
    const pro = nombres.filter((n) => /-pro/.test(n)).sort((a, b) => puntaje(b) - puntaje(a));
    const flash = nombres.filter((n) => /flash(?!-lite)/.test(n)).sort((a, b) => puntaje(b) - puntaje(a));
    return { principal: pro[0] || MODELO_TEXTO_RESPALDO, respaldo: flash[0] || "gemini-2.5-flash" };
  } catch {
    return { principal: MODELO_TEXTO_RESPALDO, respaldo: "gemini-2.5-flash" };
  }
}

// Instrucción para el Redactor: post más largo y concreto, en chileno,
// sin rastros de IA y sin repetir lo que ya salió.
export function promptRedactor(tema, { evitar = [], instrucciones = "" } = {}) {
  const ya = evitar.filter(Boolean).slice(-12).map((x) => "- " + String(x).replace(/\s+/g, " ").slice(0, 160)).join("\n");
  return [
    "Eres el redactor de contenidos de Solvatek, empresa chilena que desarrolla software a medida para pymes: páginas web, tiendas online, sistemas de gestión (ERP/CRM) y apps móviles. Sitio: solvatek.cl. WhatsApp: " + WHATSAPP + ".",
    `Escribe UN post nuevo para Instagram y Facebook sobre el tema «${tema.tema}» (eje: ${tema.eje}; palabra clave para buscadores: «${tema.keyword}»).`,
    `Idea de partida (no la copies, úsala como referencia): ${tema.copy}`,
    (PUNTOS_TEMA[tema.tema] || []).length ? "Beneficios reales que puedes usar: " + PUNTOS_TEMA[tema.tema].join("; ") + "." : "",
    "",
    "Cómo debe ser el texto (campo copy):",
    "- Español de Chile, tuteo, cercano y directo, como lo escribiría una persona del equipo. Nada de tono corporativo ni de folleto.",
    "- Primera línea: un gancho breve (máximo 120 caracteres) que termine en punto, signo de pregunta o exclamación.",
    "- Después 2 o 3 párrafos cortos con un ejemplo concreto de una pyme chilena (almacén, ferretería, clínica, taller, tienda, etc.) y qué problema resuelve el servicio.",
    "- Luego una lista de 3 o 4 beneficios concretos, cada uno en su línea, empezando con «▪️ ».",
    "- Cierre con un llamado a escribir por WhatsApp al " + WHATSAPP + " o entrar a solvatek.cl.",
    `- Entre ${MIN_COPY + 150} y ${MAX_COPY - 300} caracteres en total. Sin hashtags dentro del texto. Máximo 2 emojis en todo el texto (sin contar las viñetas).`,
    "- Sin promesas falsas ni cifras inventadas: nada de «garantizado», «100%», «el mejor», «gratis», «primero en Google asegurado», ni porcentajes o estudios que no existan.",
    "- Solo servicios que Solvatek presta: software, web, apps y sistemas. No ofrecer venta de equipos, cableado, telefonía ni soporte en terreno.",
    "- Que no suene a texto de IA: no uses rayas largas (—), ni frases como «en la era digital», «en el mundo actual», «es importante destacar», «sin lugar a dudas», «sumérgete», «lleva tu negocio al siguiente nivel», «descubre cómo», ni negritas o títulos con asteriscos o #.",
    "- No menciones inteligencia artificial, IA, Gemini ni ningún asistente, y no firmes el texto.",
    "",
    `Titular (campo titular): una frase llamativa y distinta, de máximo ${MAX_TITULAR - 10} caracteres, que irá escrita dentro de la imagen. Sin comillas ni emojis.`,
    "Hashtags (campo hashtags): entre 3 y 5, sin el símbolo #, sin espacios, en español y relacionados con el tema; el último siempre «Solvatek».",
    ya ? "\nYa se publicaron o se planearon estos textos. El tuyo debe tener otro ángulo, otro ejemplo y otro titular:\n" + ya : "",
    instrucciones ? "\nIndicaciones del dueño para el Redactor: " + instrucciones : "",
    "",
    'Responde SOLO con JSON: {"titular": "...", "copy": "...", "hashtags": ["...", "..."]}',
  ].filter((x) => x !== "").join("\n");
}

// Revisa un texto ya filtrado: si algo falla, no se usa (queda el respaldo).
export function validarTexto({ titular, copy, hashtags }, { evitar = [] } = {}) {
  const fallas = [];
  if (!titular || titular.length > MAX_TITULAR) fallas.push("titular vacío o largo");
  if (!copy || copy.length < MIN_COPY || copy.length > MAX_COPY) fallas.push(`copy de ${copy ? copy.length : 0} caracteres`);
  const gancho = String(copy || "").split(/[.!?\n]/)[0].trim();
  if (gancho.length < 10 || gancho.length > 130) fallas.push("gancho");
  if (!Array.isArray(hashtags) || hashtags.length < 3 || hashtags.length > 5) fallas.push("hashtags");
  const todo = norm(`${titular} ${copy} ${(hashtags || []).join(" ")}`);
  for (const f of [...FRASES_PROHIBIDAS, ...SERVICIOS_NO_OFRECIDOS]) if (todo.includes(norm(f))) fallas.push("frase prohibida: " + f);
  if (tieneMarcasIA(`${titular} ${copy} ${(hashtags || []).join(" ")}`)) fallas.push("marcas de IA");
  if (/\b(gratis|el mejor|los mejores|n[uú]mero 1)\b|100 ?%/i.test(`${titular} ${copy}`)) fallas.push("promesa");
  const t = norm(titular);
  if (evitar.some((x) => norm(x).startsWith(t) || norm(x) === t)) fallas.push("titular repetido");
  return fallas;
}

async function llamarGemini(clave, modelo, prompt, fetchFn) {
  const r = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": clave },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 1, responseMimeType: "application/json" } }),
    signal: AbortSignal.timeout(60000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d.error && (d.error.message || d.error.status)) || "HTTP " + r.status);
  const texto = ((d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || []).map((p) => p.text || "").join("");
  const json = JSON.parse(texto.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  return json;
}

// Escribe un post nuevo para el tema. Devuelve { ok, titular, copy, hashtags, modelo } o { ok:false, error }.
export async function redactarConGemini(clave, tema, { evitar = [], instrucciones = "", fetchFn = fetch, modelos = null } = {}) {
  const { principal, respaldo } = modelos || (await elegirModeloTexto(clave, { fetchFn }));
  const prompt = promptRedactor(tema, { evitar, instrucciones });
  const errores = [];
  for (const modelo of [...new Set([principal, respaldo])]) {
    try {
      const j = await llamarGemini(clave, modelo, prompt, fetchFn);
      const texto = {
        titular: filtroHumano(j.titular).replace(/^["«“]|["»”]$/g, "").replace(/[.]$/, ""),
        copy: filtroHumano(j.copy),
        hashtags: filtrarHashtags(j.hashtags || []),
      };
      if (!texto.hashtags.some((h) => /^solvatek$/i.test(h))) texto.hashtags = [...texto.hashtags.slice(0, 4), "Solvatek"];
      texto.hashtags = texto.hashtags.slice(0, 5);
      const fallas = validarTexto(texto, { evitar });
      if (!fallas.length) return { ok: true, ...texto, modelo };
      errores.push(`${modelo}: ${fallas.join(", ")}`);
    } catch (err) {
      errores.push(`${modelo}: ${String((err && err.message) || err).slice(0, 160)}`);
    }
  }
  return { ok: false, error: errores.join(" · ") };
}
