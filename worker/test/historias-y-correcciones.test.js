import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker, { ejecutarHistorias, promptHistoria } from "../src/index.js";
import { crearPlanSemanal, avanzarCola, revisarHistoria, PREFIJO_HISTORIA, AGENTES } from "../src/cola.js";
import { almacenMemoria, _vaciarMemoria } from "../src/almacen.js";
import { listarErrores, _vaciarErrores } from "../src/errores.js";
import { _vaciarLog } from "../src/log.js";
import { procesarComentarios } from "../src/interaccion.js";
import { leerMetricasDePublicaciones, actualizarHistorial, esLinkDePost } from "../src/metricas.js";
import { validarConfig } from "../src/config.js";

beforeEach(() => { _vaciarMemoria(); _vaciarErrores(); _vaciarLog(); });

const kvDe = (inicial = {}) => {
  const kv = new Map(Object.entries(inicial));
  return { kv, CONTROL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } };
};
const aplicar = (trabajos, cambios) => { for (const c of cambios) Object.assign(trabajos.find((t) => t.id === c.id), c); return trabajos; };

test("Historias: agente nuevo y una historia por tema con su cadena", () => {
  assert.ok(AGENTES.some((a) => a.id === "historias"));
  const trabajos = crearPlanSemanal("2026-12-07");
  const temas = new Set(trabajos.filter((t) => t.tema.startsWith(PREFIJO_HISTORIA)).map((t) => t.tema));
  assert.equal(temas.size, 3);
  const una = trabajos.filter((t) => t.tema === [...temas][0]);
  assert.deepEqual(una.map((t) => [t.agente, t.tipo]), [["historias", "encargo_historia"], ["disenador", "pieza_historia"], ["guardian", "revision_historia"], ["publicador", "publicacion_historia"]]);
  assert.match(una[0].detalle, /1080×1920.*#171310.*#FF5C00/);
  assert.ok(una[1].detalle.length <= 60);
});

test("Historias: la pieza espera el generador, el Guardián la revisa y pasa sola al Publicador", () => {
  const trabajos = crearPlanSemanal("2026-12-07");
  aplicar(trabajos, avanzarCola(trabajos, [], { generadorImagen: true }));
  const de = (tipo) => trabajos.find((t) => t.tema.startsWith(PREFIJO_HISTORIA) && t.tipo === tipo);
  assert.equal(de("encargo_historia").estado, "aprobado", "el encargo es una orden interna");
  assert.equal(de("pieza_historia").estado, "trabajando");
  de("pieza_historia").imagen = "media/x";
  for (let i = 0; i < 3; i++) aplicar(trabajos, avanzarCola(trabajos, [], { generadorImagen: true }));
  assert.equal(de("revision_historia").estado, "aprobado");
  assert.match(de("revision_historia").detalle, /✓ imagen vertical/);
  assert.equal(de("publicacion_historia").estado, "aprobado", "orgánico: sin esperar tu aprobación");
  assert.equal(revisarHistoria([{ tipo: "pieza_historia", imagen: "x", detalle: "Hecho con IA" }]).ok, false);
});

test("Historias: el prompt pide 9:16, el texto dentro y la paleta de la marca", () => {
  const t = crearPlanSemanal("2026-12-07").find((x) => x.tipo === "pieza_historia");
  const p = promptHistoria(t);
  assert.match(p, /9:16/);
  assert.ok(p.includes(`"${t.detalle}"`));
  assert.match(p, /#171310/);
  assert.match(p, /#FF5C00/);
  assert.match(p, /solvatek\.cl/);
});

test("Historias: el Publicador la sube como STORIES, una al día y en horario", async () => {
  const { kv, CONTROL } = kvDe({ "clave:instagram": "EAA-token-de-prueba-123456" });
  const env = { CONTROL };
  await worker.fetch(new Request("http://local/api/pausa", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pausar: false }) }), env);
  const semana = (await (await worker.fetch(new Request("http://local/api/estado"), env)).json()).semana;
  const trabajos = await almacenMemoria.listarTrabajos(semana);
  const historias = trabajos.filter((t) => t.tema.startsWith(PREFIJO_HISTORIA));
  // Las tres historias quedan listas para el Publicador.
  const listas = historias.map((t) => ({ ...t, estado: "aprobado", ...(t.tipo === "pieza_historia" ? { imagen: "media/" + t.id } : {}) }));
  await almacenMemoria.guardarTrabajos(listas, { reemplazar: true });
  const llamadas = [];
  const fetchFn = async (url, init = {}) => {
    llamadas.push({ url: String(url), body: String(init.body || "") });
    if (String(url).includes("/media_publish")) return new Response(JSON.stringify({ id: "story-1" }));
    return new Response(JSON.stringify({ id: "contenedor-1" }));
  };
  const mediodia = new Date("2026-12-09T15:00:00Z"); // miércoles 12:00 en Santiago
  const r = await ejecutarHistorias(env, { ahora: mediodia, fetchFn, baseUrl: "https://panel.test" });
  assert.equal(r.resumen.publicadas, 1, JSON.stringify(r) + JSON.stringify(await listarErrores({})));
  assert.equal(r.resumen.enEspera, 2, "una al día: las otras esperan");
  assert.match(llamadas[0].body, /media_type=STORIES/);
  assert.match(llamadas[0].body, /image_url=https%3A%2F%2Fpanel\.test%2Fmedia%2F/);
  const hist = JSON.parse(kv.get("metricas:historial"));
  assert.equal(hist[0].formato, "historia");
  const pub = (await almacenMemoria.listarTrabajos(semana)).find((t) => t.tipo === "publicacion_historia" && t.estado === "publicado");
  assert.ok(pub);
});

test("comentarios: una publicación borrada se marca y no se vuelve a pedir; sin permiso se detiene", async () => {
  const fetchFn = async (url) => {
    const u = String(url);
    if (u.includes("borrada/comments")) return new Response(JSON.stringify({ error: { message: "Unsupported get request. Object with ID 'borrada' does not exist, cannot be loaded due to missing permissions" } }), { status: 400 });
    if (u.includes("/comments")) return new Response(JSON.stringify({ data: [1, 2].map((n) => ({ id: "c" + n, text: "genial", username: "cliente" + n })) }));
    if (u.includes("/replies")) return new Response(JSON.stringify({ error: { message: "(#100) Missing Permission" } }), { status: 400 });
    return new Response("{}");
  };
  const { resumen } = await procesarComentarios({ token: "t", fetchFn, mediaIds: ["borrada", "viva"], fechaHoy: "2026-12-05" });
  assert.deepEqual(resumen.noExisten, ["borrada"]);
  assert.equal(resumen.sinPermiso, true);
  assert.equal(resumen.errores.length, 1, "un solo error por ronda, no uno por comentario");
  assert.match(resumen.errores[0], /instagram_manage_comments/);
});

test("Métricas trae el link real de un post guardado con el link del perfil y marca los borrados", async () => {
  const historial = [
    { mediaId: "m1", tema: "A", link: "https://www.instagram.com/solvatek.cl/" },
    { mediaId: "m2", tema: "B", link: "https://www.instagram.com/solvatek.cl/" },
  ];
  const fetchFn = async (url) => {
    const u = String(url);
    if (u.includes("m2")) return new Response(JSON.stringify({ error: { message: "Object with ID 'm2' does not exist" } }), { status: 400 });
    if (u.includes("fields=permalink")) return new Response(JSON.stringify({ permalink: "https://www.instagram.com/p/ABC123/" }));
    return new Response(JSON.stringify({ data: [{ name: "reach", values: [{ value: 40 }] }] }));
  };
  const nuevo = actualizarHistorial(historial, await leerMetricasDePublicaciones(historial, { token: "t", fetchFn }));
  assert.equal(nuevo[0].link, "https://www.instagram.com/p/ABC123/");
  assert.equal(nuevo[0].metricas.alcance, 40);
  assert.equal(nuevo[0].metricas.permalink, undefined);
  assert.equal(nuevo[1].noExiste, true);
  assert.equal(esLinkDePost("https://www.instagram.com/solvatek.cl/"), false);
});

test("Analíticas entrega las publicaciones reales con su link", async () => {
  const { CONTROL } = kvDe({ "metricas:historial": JSON.stringify([{ mediaId: "m1", tema: "A", fechaISO: "2026-12-04T05:30:00Z", link: "https://www.instagram.com/p/ABC/", linkFacebook: "https://www.facebook.com/1_2" }, { mediaId: "m2", tema: "B", link: "https://www.instagram.com/solvatek.cl/" }]) });
  const d = await (await worker.fetch(new Request("http://local/api/analiticas"), { CONTROL })).json();
  assert.equal(d.reales[0].tema, "B");
  assert.equal(d.reales[0].link, null, "el link del perfil no se muestra como link del post");
  assert.equal(d.reales[1].link, "https://www.instagram.com/p/ABC/");
  assert.equal(d.reales[1].linkFacebook, "https://www.facebook.com/1_2");
});

test("Configuración: competidores y rubros de Crecimiento", () => {
  const def = validarConfig({}).config.crecimiento;
  assert.ok(def.competidores.length > 0);
  assert.ok(def.rubros.includes("desarrollo de software"));
  const r = validarConfig({ crecimiento: { competidores: "@Agencia.Web\nhttps://www.instagram.com/dev_cl/", rubros: "páginas web\ninformática" } });
  assert.deepEqual(r.config.crecimiento.competidores, ["agencia.web", "dev_cl"]);
  assert.deepEqual(r.config.crecimiento.rubros, ["páginas web", "informática"]);
  assert.equal(validarConfig({ crecimiento: { rubros: "" } }).ok, false);
});
