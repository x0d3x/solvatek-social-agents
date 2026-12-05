// Pestaña Prospectos: cuentas de Instagram y Facebook que siguen a la
// competencia, pegadas a mano por Carlos. La API de Meta no entrega listas
// de seguidores (ni de cuentas ajenas ni de la propia), así que el sistema
// no las recolecta: solo las guarda, las ordena y lleva la cuenta de cuántas
// siguió hoy para no pasar los topes de Configuración.

export const REDES = ["instagram", "facebook"];
export const ESTADOS_SEGUIDOR = ["pendiente", "seguido", "descartado"];
export const MAX_SEGUIDORES = 5000;
const MAX_TEXTO = 100000;
// Palabras que aparecen al copiar la ventana de seguidores y no son cuentas.
const NO_SON_CUENTAS = new Set(["seguir", "siguiendo", "eliminar", "follow", "following", "remove", "verificado", "verified", "mensaje", "message", "seguidores", "followers", "seguidos", "buscar", "search", "ver", "mas", "más"]);

const IG = /^[a-z0-9._]{1,30}$/;
const FB = /^[a-z0-9.]{1,50}$/;

function desdeUrl(pieza) {
  const m = pieza.match(/(?:https?:\/\/)?(?:www\.|m\.|web\.)?(instagram\.com|facebook\.com|fb\.com)\/([^\s/?#]+)(?:\/?\??([^\s#]*))?/i);
  if (!m) return null;
  const red = /instagram/i.test(m[1]) ? "instagram" : "facebook";
  if (red === "facebook" && m[2].toLowerCase() === "profile.php") {
    const id = (m[3] || "").match(/(?:^|&)id=(\d+)/);
    return id ? { red, usuario: id[1] } : null;
  }
  return { red, usuario: m[2] };
}

// Lee cuentas de un texto pegado: una por línea, o separadas por coma,
// punto y coma o tabulación. Acepta @usuario, usuario y links de perfil.
// Las líneas con espacios (nombres visibles) se ignoran.
export function leerCuentas(texto, redPorDefecto = "instagram") {
  const cuentas = [];
  const ignoradas = [];
  const vistas = new Set();
  for (const bruta of String(texto || "").slice(0, MAX_TEXTO).split(/[\n\r,;\t]+/)) {
    const pieza = bruta.trim();
    if (!pieza) continue;
    let red = redPorDefecto;
    let usuario = null;
    const url = desdeUrl(pieza);
    if (url) ({ red, usuario } = url);
    else if (!/\s/.test(pieza)) usuario = pieza.replace(/^@/, "");
    usuario = usuario && usuario.toLowerCase().replace(/\/+$/, "");
    // En Instagram un nombre de usuario no puede ser solo números; en
    // Facebook sí (es el id de profile.php).
    const valido = usuario && (red === "instagram" ? IG : FB).test(usuario) && !NO_SON_CUENTAS.has(usuario) && !(red === "instagram" && /^\d+$/.test(usuario));
    if (!valido) { ignoradas.push(pieza.slice(0, 60)); continue; }
    const clave = red + ":" + usuario;
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    cuentas.push({ red, usuario });
  }
  return { cuentas, ignoradas };
}

export function claveSeguidor(s) { return s.red + ":" + s.usuario; }

export function enlacePerfil(s) {
  if (s.red === "instagram") return `https://www.instagram.com/${s.usuario}/`;
  return /^\d+$/.test(s.usuario) ? `https://www.facebook.com/profile.php?id=${s.usuario}` : `https://www.facebook.com/${s.usuario}`;
}

// Agrega las cuentas nuevas a la lista; las que ya estaban no se tocan.
export function agregarSeguidores(lista, cuentas, { origen = "", ahora = new Date() } = {}) {
  const existentes = new Set(lista.map(claveSeguidor));
  const nuevas = [];
  let repetidas = 0;
  for (const c of cuentas) {
    if (existentes.has(claveSeguidor(c))) { repetidas++; continue; }
    existentes.add(claveSeguidor(c));
    nuevas.push({ red: c.red, usuario: c.usuario, origen: String(origen || "").trim().replace(/^@/, "").slice(0, 80), estado: "pendiente", agregado: ahora.toISOString() });
  }
  const espacio = Math.max(0, MAX_SEGUIDORES - lista.length);
  const entran = nuevas.slice(0, espacio);
  return { lista: [...lista, ...entran], agregadas: entran.length, repetidas, sinEspacio: nuevas.length - entran.length };
}

// Cuántas cuentas marcó como seguidas hoy (fecha de Santiago) y en la última hora.
export function seguidosRecientes(lista, fechaHoy, ahora = new Date()) {
  let hoy = 0, hora = 0;
  for (const s of lista) {
    if (s.estado !== "seguido" || !s.seguidoEl) continue;
    if (s.seguidoDia === fechaHoy) hoy++;
    if (ahora - new Date(s.seguidoEl) < 3600e3) hora++;
  }
  return { hoy, hora };
}
