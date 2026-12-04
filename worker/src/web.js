// Sitio solvatek.cl: visitas (solo Chile) y mensajes del formulario.
// Viene de la versión que estaba en producción (2026-12-04).

export function clasificarOrigen({ url = "", referrer = "" } = {}) {
  let params;
  try {
    params = new URL(url).searchParams;
  } catch {
    params = new URLSearchParams();
  }
  const utmSource = (params.get("utm_source") || "").toLowerCase();
  const utmMedium = (params.get("utm_medium") || "").toLowerCase();
  const fbclid = params.get("fbclid");
  const gclid = params.get("gclid");
  const ref = String(referrer || "").toLowerCase();
  const esPago = ["cpc", "ppc", "paid", "ads", "publicidad", "paid_social", "paidsocial"].includes(utmMedium) || !!fbclid || !!gclid;
  const deInstagram = utmSource.includes("instagram") || ref.includes("instagram.com");
  const deFacebook = utmSource.includes("facebook") || utmSource === "fb" || ref.includes("facebook.com") || ref.includes("fb.com");
  const deGoogle = utmSource.includes("google") || ref.includes("google.");
  if (esPago) {
    if (deInstagram) return "instagram_ads";
    if (deFacebook) return "facebook_ads";
    if (gclid || deGoogle) return "meta_ads";
    return "meta_ads";
  }
  if (deInstagram) return "instagram";
  if (deFacebook) return "facebook";
  if (deGoogle) return "google";
  if (ref) return "referido";
  return "directo";
}
export function registroVisitasVacio() {
  return { porDia: {}, recientes: [] };
}
export function registrarVisita(registro, { fecha = new Date(), origen, url = "", pais }) {
  const r = registro && registro.porDia ? registro : registroVisitasVacio();
  if (pais && pais !== "CL") return r;
  const dia = fecha.toISOString().slice(0, 10);
  const d = r.porDia[dia] || { total: 0, origenes: {} };
  d.total++;
  d.origenes[origen] = (d.origenes[origen] || 0) + 1;
  r.porDia[dia] = d;
  r.recientes.unshift({ fecha: fecha.toISOString(), origen, url: String(url).slice(0, 300), pais: pais || null });
  if (r.recientes.length > 100) r.recientes.length = 100;
  const dias = Object.keys(r.porDia).sort();
  while (dias.length > 35) delete r.porDia[dias.shift()];
  return r;
}
export function validarContacto(datos) {
  const str = (v, max) => typeof v === "string" ? v.trim().slice(0, max) : "";
  const contacto = {
    nombre: str(datos?.nombre, 80),
    empresa: str(datos?.empresa, 80),
    correo: str(datos?.correo || datos?.email, 120),
    telefono: str(datos?.telefono, 40),
    mensaje: str(datos?.mensaje, 2e3)
  };
  if (!contacto.nombre) return { ok: false, error: "falta el nombre" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contacto.correo)) return { ok: false, error: "correo inválido" };
  if (!contacto.mensaje) return { ok: false, error: "falta el mensaje" };
  return { ok: true, contacto };
}
