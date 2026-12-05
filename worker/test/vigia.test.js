import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker, { ejecutarVigia, ejecutarPublicacion } from "../src/index.js";
import { evaluarRiesgo, yaPublicadoEnCuenta } from "../src/vigia.js";
import { validarConfig } from "../src/config.js";
import { almacenMemoria, _vaciarMemoria } from "../src/almacen.js";
import { listarErrores, _vaciarErrores } from "../src/errores.js";
import { _vaciarLog } from "../src/log.js";

beforeEach(() => { _vaciarMemoria(); _vaciarErrores(); _vaciarLog(); });

const kvDe = (inicial = {}) => {
  const kv = new Map(Object.entries(inicial));
  return { kv, CONTROL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } };
};
const AHORA = new Date("2026-12-09T15:00:00Z");
const hace = (h) => new Date(AHORA - h * 36e5).toISOString();
const config = validarConfig({}).config;

test("Vigía: sin excesos el nivel es ok", () => {
  const r = evaluarRiesgo({ posts: [{ id: "1", caption: "Hola", timestamp: hace(30) }], historias: [{ id: "h" }], cuota: { usada: 1, total: 50 } }, config, { ahora: AHORA });
  assert.equal(r.nivel, "ok");
  assert.equal(r.conteos.postsInstagram24h, 0);
  assert.equal(r.conteos.postsInstagram7d, 1);
  assert.equal(r.conteos.historiasActivas, 1);
});

test("Vigía: muchos posts, repetidos, historias y cupo alto son riesgo", () => {
  const posts = [
    { id: "1", caption: "Tu negocio necesita una web que venda #Solvatek", timestamp: hace(1) },
    { id: "2", caption: "Tu negocio necesita una web que venda #PymesChile", timestamp: hace(2) },
    { id: "3", caption: "Otro", timestamp: hace(3) },
    { id: "4", caption: "Otro más", timestamp: hace(5) },
  ];
  const r = evaluarRiesgo({ posts, historias: [1, 2, 3, 4, 5, 6].map((n) => ({ id: "h" + n })), cuota: { usada: 45, total: 50 }, postsFacebook: [] }, config, { ahora: AHORA, respuestasHoy: 20 });
  assert.equal(r.nivel, "riesgo");
  const textos = r.alertas.map((a) => a.texto).join(" | ");
  assert.match(textos, /4 posts en Instagram en 24 h/);
  assert.match(textos, /post repetido/);
  assert.match(textos, /6 historias activas/);
  assert.match(textos, /cupo de publicación de la API al 90%/);
  assert.match(textos, /tope de 20/);
  assert.match(textos, /h de diferencia/);
});

test("Vigía: lee la cuenta en Meta, guarda el informe y avisa una sola vez", async () => {
  const { kv, CONTROL } = kvDe({ "clave:instagram": "EAA-token-de-prueba-123456" });
  const fetchFn = async (url) => {
    const u = String(url);
    if (u.includes("/media?")) return new Response(JSON.stringify({ data: [1, 2, 3, 4].map((n) => ({ id: "m" + n, caption: "Post " + n, timestamp: hace(n), media_product_type: "FEED" })) }));
    if (u.includes("/stories")) return new Response(JSON.stringify({ data: [] }));
    if (u.includes("content_publishing_limit")) return new Response(JSON.stringify({ data: [{ quota_usage: 4, config: { quota_total: 50, quota_duration: 86400 } }] }));
    if (u.includes("published_posts")) return new Response(JSON.stringify({ data: [] }));
    return new Response("{}");
  };
  const r = await ejecutarVigia({ CONTROL }, { fetchFn, ahora: AHORA, forzar: true });
  assert.equal(r.informe.nivel, "riesgo");
  assert.equal(JSON.parse(kv.get("vigia:informe")).conteos.cupoApi.total, 50);
  await ejecutarVigia({ CONTROL }, { fetchFn, ahora: AHORA, forzar: true });
  assert.equal((await listarErrores({})).filter((e) => e.origen === "vigia").length, 1, "el mismo riesgo se avisa una sola vez");
});

test("Publicador: no sube un post cuyo texto ya está en Instagram ni el mismo tema de la semana", async () => {
  const caption = "Ya publicado en la cuenta, con su texto completo";
  assert.ok(yaPublicadoEnCuenta(caption + "\n\n#Solvatek", [{ id: "x", caption }]));
  assert.equal(yaPublicadoEnCuenta("Otro texto", [{ id: "x", caption }]), null);

  const { CONTROL } = kvDe({ "clave:instagram": "EAA-token-de-prueba-123456" });
  const env = { CONTROL };
  await worker.fetch(new Request("http://local/api/pausa", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pausar: false }) }), env);
  const semana = (await (await worker.fetch(new Request("http://local/api/estado"), env)).json()).semana;
  const trabajos = await almacenMemoria.listarTrabajos(semana);
  const post = trabajos.find((t) => t.tipo === "publicacion");
  const copy = trabajos.find((t) => t.tema === post.tema && t.tipo === "copy");
  await almacenMemoria.guardarTrabajos(trabajos.map((t) => (t.tema === post.tema ? { ...t, estado: "aprobado", ...(t.tipo === "pieza_imagen" ? { imagen: "media/" + t.id } : {}) } : t.tipo === "publicacion" ? { ...t, estado: "rechazado" } : t)), { reemplazar: true });
  const enviados = [];
  const fetchFn = async (url, init = {}) => {
    const u = String(url);
    if (init.body) enviados.push(u);
    if (u.includes("/media?")) return new Response(JSON.stringify({ data: [{ id: "viejo", caption: copy.detalle + "\n\n#Solvatek", timestamp: hace(40), permalink: "https://www.instagram.com/p/VIEJO/" }] }));
    return new Response(JSON.stringify({ data: [] }));
  };
  await ejecutarPublicacion(env, { ahora: AHORA, fetchFn, baseUrl: "https://panel.test" });
  assert.equal(enviados.length, 0, "no se envió nada a Meta");
  const t = (await almacenMemoria.listarTrabajos(semana)).find((x) => x.id === post.id);
  assert.equal(t.estado, "bloqueado");
  assert.match(t.motivoRechazo, /repetido: ese texto ya está en Instagram \(https:\/\/www\.instagram\.com\/p\/VIEJO\/\)/);
});

test("Publicador: con riesgo reciente del Vigía, el post espera", async () => {
  const informe = { fecha: AHORA.toISOString(), nivel: "riesgo", alertas: [{ nivel: "riesgo", texto: "4 posts en Instagram en 24 h (tope 2)" }], conteos: {} };
  const { CONTROL } = kvDe({ "clave:instagram": "EAA-token-de-prueba-123456", "vigia:informe": JSON.stringify(informe) });
  const env = { CONTROL };
  await worker.fetch(new Request("http://local/api/pausa", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pausar: false }) }), env);
  const semana = (await (await worker.fetch(new Request("http://local/api/estado"), env)).json()).semana;
  const trabajos = await almacenMemoria.listarTrabajos(semana);
  const post = trabajos.find((t) => t.tipo === "publicacion");
  await almacenMemoria.guardarTrabajos([{ ...post, estado: "aprobado" }], { reemplazar: true });
  const r = await ejecutarPublicacion(env, { ahora: AHORA, fetchFn: async () => new Response("{}"), baseUrl: "https://panel.test" });
  assert.equal(r.resumen.publicados, 0);
  const t = (await almacenMemoria.listarTrabajos(semana)).find((x) => x.id === post.id);
  assert.equal(t.estado, "aprobado");
  assert.match(t.esperaIntervalo, /Vigía ve riesgo de bloqueo/);
});
