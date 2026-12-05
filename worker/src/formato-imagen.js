// Formato de las imágenes antes de publicar.
// Instagram solo publica imágenes JPEG; Facebook acepta JPEG, PNG, GIF, BMP
// y TIFF. Como el mismo archivo sale a las dos redes, el Publicador lo
// manda siempre en JPEG: reconoce el formato real por sus primeros bytes
// (no por la extensión ni por lo que dice el generador) y, si no es JPEG,
// lo convierte con Cloudflare Images (binding IMAGES de wrangler.toml).

export const FORMATO_META = "image/jpeg";

// Formato real según la firma del archivo.
export function detectarFormato(bytes) {
  const b = bytes || new Uint8Array();
  const es = (...firma) => firma.every((v, i) => v === null || b[i] === v);
  if (es(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (es(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (es(0x52, 0x49, 0x46, 0x46, null, null, null, null, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (es(0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (es(0x42, 0x4d)) return "image/bmp";
  if (es(0x49, 0x49, 0x2a, 0x00) || es(0x4d, 0x4d, 0x00, 0x2a)) return "image/tiff";
  if (es(null, null, null, null, 0x66, 0x74, 0x79, 0x70)) return "image/heic";
  return null;
}

export const NOMBRE_FORMATO = { "image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WebP", "image/gif": "GIF", "image/bmp": "BMP", "image/tiff": "TIFF", "image/heic": "HEIC/AVIF" };

export function deBase64(texto) {
  return Uint8Array.from(atob(texto), (c) => c.charCodeAt(0));
}
export function aBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// Convierte a JPEG con Cloudflare Images. Lanza un error claro si no se puede.
export async function convertirAJpeg(env, bytes) {
  if (!(env && env.IMAGES)) throw new Error("falta el binding IMAGES de Cloudflare Images en el Worker");
  const entrada = new Response(bytes).body;
  const salida = await env.IMAGES.input(entrada).output({ format: FORMATO_META, quality: 90 });
  const jpeg = new Uint8Array(await salida.response().arrayBuffer());
  if (detectarFormato(jpeg) !== FORMATO_META) throw new Error("Cloudflare Images no devolvió un JPEG");
  return jpeg;
}
