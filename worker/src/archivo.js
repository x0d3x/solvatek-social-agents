// Archivo de imágenes: cada 3 días, las imágenes generadas que ya no se
// necesitan (su post se publicó o se rechazó) se copian al repositorio de
// GitHub de Carlos y recién entonces se borran de Cloudflare (KV), para no
// llenar la base. Las que esperan aprobación o publicación se quedan: el
// panel las muestra y Meta las descarga desde /media.
//
// El token de GitHub se pega en Conectores («GitHub (archivo de imágenes)»),
// como todas las APIs. Sin token no se archiva ni se borra nada aquí.

export const ARCHIVO = {
  repo: "x0d3x/solvatek-social-agents",
  rama: "archivo-imagenes",
  carpeta: "imagenes",
  cadaDias: 3,
};
const ULTIMO = "archivo_imagenes:ultimo";
const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/webp": "webp" };
// Estados en que un trabajo todavía necesita su imagen.
const EN_CURSO = ["en_cola", "trabajando", "esperando_aprobacion", "aprobado", "bloqueado"];

export const semanaDeId = (id) => (String(id).match(/^(\d{4}-\d{2}-\d{2})/) || [])[1] || null;

// ¿La imagen del trabajo `id` todavía hace falta? Manda el trabajo final de
// su tema (la publicación del post o la campaña del anuncio).
export function imagenEnUso(id, trabajos) {
  const t = trabajos.find((x) => x.id === id);
  if (!t) return false;
  const final = trabajos.find((x) => x.semana === t.semana && x.tema === t.tema && (x.tipo === "publicacion" || x.tipo === "campana"));
  return EN_CURSO.includes((final || t).estado);
}

export const rutaArchivo = (id, mime) => `${ARCHIVO.carpeta}/${semanaDeId(id) || "sin-semana"}/${id}.${EXT[mime] || "png"}`;

async function subirAGitHub(token, ruta, base64, mensaje, fetchFn) {
  const url = `https://api.github.com/repos/${ARCHIVO.repo}/contents/${ruta.split("/").map(encodeURIComponent).join("/")}`;
  const cab = { authorization: "Bearer " + token, accept: "application/vnd.github+json", "user-agent": "solvatek-social-agents", "content-type": "application/json" };
  const r = await fetchFn(url, { method: "PUT", headers: cab, body: JSON.stringify({ message: mensaje, content: base64, branch: ARCHIVO.rama }) });
  if (r.status === 200 || r.status === 201) return { ok: true };
  // 422: ya existe un archivo con ese nombre (se archivó antes).
  if (r.status === 422) {
    const g = await fetchFn(url + "?ref=" + encodeURIComponent(ARCHIVO.rama), { headers: cab });
    if (g.ok) return { ok: true, yaEstaba: true };
  }
  let error = "GitHub respondió " + r.status;
  try { const d = await r.json(); if (d && d.message) error += ": " + d.message; } catch {}
  return { ok: false, error };
}

// Recorre las imágenes guardadas, archiva y borra las que ya no se usan.
// `listarTrabajos(semana)` y `quitarImagenes(ids)` vienen del almacén.
export async function archivarImagenes(env, { token, listarTrabajos, quitarImagenes, ahora = new Date(), fetchFn = fetch, forzar = false }) {
  if (!(env && env.CONTROL)) return { ok: true, omitido: "sin base de control" };
  if (!token) return { ok: true, omitido: "falta el token de GitHub en Conectores" };
  const ultimo = Number(await env.CONTROL.get(ULTIMO)) || 0;
  if (!forzar && ahora.getTime() - ultimo < ARCHIVO.cadaDias * 86400000) return { ok: true, omitido: "todavía no pasan 3 días" };

  const claves = [];
  let cursor;
  do {
    const p = await env.CONTROL.list({ prefix: "imagen:", cursor });
    claves.push(...p.keys.map((k) => k.name));
    cursor = p.list_complete ? null : p.cursor;
  } while (cursor);

  const porSemana = new Map();
  const trabajosDe = async (semana) => {
    if (!semana) return [];
    if (!porSemana.has(semana)) porSemana.set(semana, await listarTrabajos(semana).catch(() => []));
    return porSemana.get(semana);
  };

  const archivadas = [], enUso = [], fallidas = [];
  for (const clave of claves) {
    const id = clave.slice("imagen:".length);
    if (imagenEnUso(id, await trabajosDe(semanaDeId(id)))) { enUso.push(id); continue; }
    const txt = await env.CONTROL.get(clave);
    if (!txt) continue;
    let img;
    try { img = JSON.parse(txt); } catch { fallidas.push({ id, error: "imagen ilegible" }); continue; }
    const ruta = rutaArchivo(id, img.mime);
    const r = await subirAGitHub(token, ruta, img.data, `Archivo de imagen ${id}`, fetchFn).catch((err) => ({ ok: false, error: String((err && err.message) || err) }));
    if (!r.ok) { fallidas.push({ id, error: r.error }); continue; }
    await env.CONTROL.delete(clave);
    archivadas.push({ id, ruta });
  }
  if (archivadas.length) await quitarImagenes(archivadas.map((a) => a.id));
  // Si nada se pudo archivar, se reintenta en 6 horas en vez de 3 días.
  const reintento = fallidas.length && !archivadas.length ? ARCHIVO.cadaDias * 86400000 - 6 * 3600000 : 0;
  await env.CONTROL.put(ULTIMO, String(ahora.getTime() - reintento));
  return { ok: !fallidas.length, archivadas, enUso, fallidas, repo: ARCHIVO.repo, rama: ARCHIVO.rama };
}
