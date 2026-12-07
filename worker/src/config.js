// Configuración de ritmos de publicación e interacción (anti-baneo).
// Lógica pura: valores recomendados, topes duros, validación y la regla
// que decide si el Publicador puede publicar en un momento dado.

// Valores por defecto recomendados para una cuenta de empresa pequeña en
// Instagram/Facebook: pocos posts, separados y en horario humano, con
// interacción en tandas cortas. Meta no publica un número de posts o
// comentarios que cause bloqueo: su política de spam habla de frecuencias
// «muy altas» y de contenido repetido. Estos números son un ritmo prudente,
// no un límite oficial (análisis del 2026-12-05 en contexto/04).
export const CONFIG_RECOMENDADA = {
  zonaHoraria: "America/Santiago",
  publicacion: {
    maxPostsDia: 2,            // posts por día
    maxPostsSemana: 7,         // posts por semana (lunes a domingo)
    minHorasEntrePosts: 4,     // separación mínima entre dos posts
    horaInicio: "09:00",       // primera hora permitida
    horaFin: "21:00",          // última hora permitida
    dias: [1, 2, 3, 4, 5, 6],  // 0 = domingo … 6 = sábado (domingo libre)
    variacionMinutos: 15,      // desfase al azar para no publicar siempre a la misma hora exacta
    esperaTrasErrorMin: 60,    // si Meta rechaza un post, espera antes de reintentar
  },
  interaccion: {
    maxSeguirDia: 50,          // cuentas seguidas por día
    maxSeguirHora: 10,         // ritmo máximo por hora
    tamanoTanda: 10,           // cuentas por tanda confirmada
    minutosEntreTandas: 60,    // pausa entre tandas
    maxComentariosDia: 20,     // comentarios hechos por la cuenta al día
  },
  // Vigía: umbrales del aviso de riesgo de bloqueo. Lo único con número
  // oficial es el cupo de la API de publicación (Meta lo informa en vivo:
  // hoy 50 en 24 h, y las historias cuentan en el mismo cupo) y el máximo
  // de 5 hashtags por post de Instagram (desde diciembre de 2025).
  vigia: {
    cupoAtencionPct: 50,       // % del cupo de la API usado en 24 h que da «atención»
    cupoRiesgoPct: 80,         // % del cupo que da «riesgo»
    maxHashtags: 5,            // hashtags por post en Instagram (tope de Instagram)
    diasRepeticion: 7,         // días en que un texto repetido cuenta como spam
  },
  // Crecimiento: competencia del rubro cuyos seguidores se revisan a mano
  // (pestaña Prospectos) y que mide el radar los lunes.
  crecimiento: {
    competidores: ["defontana", "buk", "chipax", "kibernum", "sonda.latam"],
    rubros: ["informática", "desarrollo de software", "creación de páginas web", "soluciones informáticas"],
  },
};
export const MAX_COMPETIDORES = 30;
export const MAX_RUBROS = 10;
const USUARIO_IG = /^[a-z0-9._]{1,30}$/;

// Topes duros: fuera de estos rangos el valor se rechaza. [mínimo, máximo]
export const LIMITES = {
  publicacion: {
    maxPostsDia: [1, 5],
    maxPostsSemana: [1, 25],
    minHorasEntrePosts: [1, 24],
    variacionMinutos: [0, 60],
    esperaTrasErrorMin: [15, 1440],
  },
  interaccion: {
    maxSeguirDia: [0, 100],
    maxSeguirHora: [0, 20],
    tamanoTanda: [1, 20],
    minutosEntreTandas: [30, 720],
    maxComentariosDia: [0, 50],
  },
  vigia: {
    cupoAtencionPct: [10, 90],
    cupoRiesgoPct: [20, 95],
    maxHashtags: [1, 5],
    diasRepeticion: [1, 30],
  },
};

// Campos donde un número mayor es más riesgoso (los demás: menor es más riesgoso).
const MAS_ES_RIESGO = new Set(["maxPostsDia", "maxPostsSemana", "maxSeguirDia", "maxSeguirHora", "tamanoTanda", "maxComentariosDia", "cupoAtencionPct", "cupoRiesgoPct", "maxHashtags"]);

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const aMinutos = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const copia = (o) => JSON.parse(JSON.stringify(o));

// Valida y completa una configuración. Devuelve la versión limpia, los
// errores (impiden guardar) y los avisos (valores sobre lo recomendado).
export function validarConfig(entrada = {}) {
  const config = copia(CONFIG_RECOMENDADA);
  const errores = [], avisos = [];
  for (const seccion of ["publicacion", "interaccion", "vigia"]) {
    const dada = (entrada && entrada[seccion]) || {};
    for (const [campo, [min, max]] of Object.entries(LIMITES[seccion])) {
      if (dada[campo] === undefined) continue;
      const v = Number(dada[campo]);
      if (!Number.isInteger(v) || v < min || v > max) { errores.push(`${campo}: debe ser un número entero entre ${min} y ${max}`); continue; }
      config[seccion][campo] = v;
      const rec = CONFIG_RECOMENDADA[seccion][campo];
      if (MAS_ES_RIESGO.has(campo) ? v > rec : v < rec) avisos.push(`${campo}: ${v} es más riesgoso que lo recomendado (${rec})`);
    }
  }
  const p = (entrada && entrada.publicacion) || {};
  for (const campo of ["horaInicio", "horaFin"]) {
    if (p[campo] === undefined) continue;
    if (!HORA.test(String(p[campo]))) errores.push(`${campo}: usa el formato HH:MM`);
    else config.publicacion[campo] = String(p[campo]);
  }
  if (p.dias !== undefined) {
    const dias = Array.isArray(p.dias) ? [...new Set(p.dias.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort() : [];
    if (!dias.length) errores.push("dias: elige al menos un día de publicación");
    else config.publicacion.dias = dias;
  }
  const cr = (entrada && entrada.crecimiento) || {};
  if (cr.competidores !== undefined) {
    const lista = (Array.isArray(cr.competidores) ? cr.competidores : String(cr.competidores).split(/[\s,;]+/))
      .map((u) => String(u).trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/.*$/, "").toLowerCase()).filter(Boolean);
    const malas = lista.filter((u) => !USUARIO_IG.test(u));
    if (malas.length) errores.push(`competidores: no parecen cuentas de Instagram: ${malas.slice(0, 5).join(", ")}`);
    else if (new Set(lista).size > MAX_COMPETIDORES) errores.push(`competidores: máximo ${MAX_COMPETIDORES}`);
    else config.crecimiento.competidores = [...new Set(lista)];
  }
  if (cr.rubros !== undefined) {
    const lista = (Array.isArray(cr.rubros) ? cr.rubros : String(cr.rubros).split(/[\n,;]+/)).map((r) => String(r).trim().slice(0, 60)).filter(Boolean);
    if (!lista.length) errores.push("rubros: escribe al menos uno");
    else if (lista.length > MAX_RUBROS) errores.push(`rubros: máximo ${MAX_RUBROS}`);
    else config.crecimiento.rubros = [...new Set(lista)];
  }
  const c = config.publicacion, i = config.interaccion;
  if (aMinutos(c.horaFin) <= aMinutos(c.horaInicio)) errores.push("horaFin: debe ser posterior a horaInicio");
  else {
    const ventana = (aMinutos(c.horaFin) - aMinutos(c.horaInicio)) / 60;
    if ((c.maxPostsDia - 1) * c.minHorasEntrePosts > ventana)
      avisos.push(`con ${c.minHorasEntrePosts} h de separación no caben ${c.maxPostsDia} posts entre ${c.horaInicio} y ${c.horaFin}: se publicarán menos`);
  }
  if (c.maxPostsDia > c.maxPostsSemana) errores.push("maxPostsDia: no puede superar a maxPostsSemana");
  if (config.vigia.cupoAtencionPct >= config.vigia.cupoRiesgoPct) errores.push("cupoAtencionPct: debe ser menor que cupoRiesgoPct");
  if (i.maxSeguirHora > i.maxSeguirDia) errores.push("maxSeguirHora: no puede superar a maxSeguirDia");
  if (i.tamanoTanda > Math.max(1, i.maxSeguirHora)) errores.push("tamanoTanda: no puede superar a maxSeguirHora");
  return { ok: errores.length === 0, config, errores, avisos };
}

// Fecha y hora local (zona de la config) de un instante.
function local(fecha, zona) {
  const partes = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23",
  }).formatToParts(fecha).map((p) => [p.type, p.value]));
  const dia = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(partes.weekday);
  const fechaISO = `${partes.year}-${partes.month}-${partes.day}`;
  const lunes = new Date(fechaISO + "T00:00:00Z");
  lunes.setUTCDate(lunes.getUTCDate() - ((dia + 6) % 7));
  return { fechaISO, dia, minutos: Number(partes.hour) * 60 + Number(partes.minute), semana: lunes.toISOString().slice(0, 10) };
}

// ¿Puede el Publicador publicar ahora? `publicadas` son las fechas (Date o
// ISO) de los posts ya hechos. Devuelve { ok, motivo }.
export function puedePublicar(config, publicadas = [], ahora = new Date()) {
  const { publicacion: c, zonaHoraria } = config;
  const hoy = local(ahora, zonaHoraria);
  if (!c.dias.includes(hoy.dia)) return { ok: false, motivo: "hoy no es día de publicación" };
  if (hoy.minutos < aMinutos(c.horaInicio) || hoy.minutos > aMinutos(c.horaFin)) return { ok: false, motivo: `fuera del horario ${c.horaInicio}–${c.horaFin}` };
  const previas = publicadas.map((f) => new Date(f)).filter((f) => !isNaN(f));
  const locales = previas.map((f) => local(f, zonaHoraria));
  if (locales.filter((l) => l.fechaISO === hoy.fechaISO).length >= c.maxPostsDia) return { ok: false, motivo: `ya se publicaron ${c.maxPostsDia} posts hoy` };
  if (locales.filter((l) => l.semana === hoy.semana).length >= c.maxPostsSemana) return { ok: false, motivo: `ya se publicaron ${c.maxPostsSemana} posts esta semana` };
  const ultima = previas.reduce((m, f) => (f > m ? f : m), new Date(0));
  const horas = (ahora - ultima) / 3600000;
  if (horas < c.minHorasEntrePosts) return { ok: false, motivo: `faltan ${Math.ceil((c.minHorasEntrePosts - horas) * 60)} min para cumplir ${c.minHorasEntrePosts} h desde el último post` };
  return { ok: true, motivo: "dentro de los límites" };
}

// Próximo turno en que el Publicador podría sacar un post: la primera
// vuelta del cron (cada 30 minutos, en :00 y :30) que cumple días, horario,
// topes y separación. Devuelve la fecha o null si no hay en 8 días.
export function proximoTurno(config, publicadas = [], ahora = new Date()) {
  const paso = 30 * 60000;
  let t = Math.ceil(ahora.getTime() / paso) * paso;
  for (let i = 0; i < 8 * 48; i++, t += paso) {
    if (puedePublicar(config, publicadas, new Date(t)).ok) return new Date(t);
  }
  return null;
}
