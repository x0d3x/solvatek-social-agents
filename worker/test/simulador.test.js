import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { simularRespuestas, COMENTARIOS_DE_PRUEBA } from "../src/simulador.js";
import { _vaciarMemoria, almacenMemoria } from "../src/almacen.js";
import { _vaciarErrores } from "../src/errores.js";
import { _vaciarLog } from "../src/log.js";

beforeEach(() => { _vaciarMemoria(); _vaciarErrores(); _vaciarLog(); });

const kvDe = (inicial = {}) => {
  const kv = new Map(Object.entries(inicial));
  return { kv, CONTROL: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } };
};

test("Simulador: los comentarios de prueba se responden, el spam y la cuenta propia se omiten", () => {
  const r = simularRespuestas();
  assert.equal(r.length, COMENTARIOS_DE_PRUEBA.length);
  const de = (u) => r.find((x) => x.usuario === u);
  assert.equal(de("cliente.prueba4").clase, "spam");
  assert.equal(de("cliente.prueba4").respuesta, null);
  assert.equal(de("solvatek.cl").clase, "propio");
  assert.equal(de("cliente.prueba1").accion, "se responde");
  assert.ok(de("cliente.prueba1").respuesta);
});

test("Simulador: respeta el tope de respuestas del día", () => {
  const r = simularRespuestas(undefined, { tope: 1 });
  assert.equal(r.filter((x) => x.accion === "se responde").length, 1);
  assert.ok(r.some((x) => /tope de 1/.test(x.accion)));
});

test("Simulador: arma posts, historias y anuncio de la semana sin llamar a Meta ni a Gemini", async () => {
  const { CONTROL } = kvDe({ "clave:instagram": "EAA-token-de-prueba-123456" });
  const env = { CONTROL };
  const original = globalThis.fetch;
  let llamadas = 0;
  globalThis.fetch = async () => { llamadas++; return new Response("{}"); };
  try {
    await worker.fetch(new Request("http://local/api/pausa", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pausar: true }) }), env);
    const res = await worker.fetch(new Request("http://local/api/simulador"), env);
    assert.equal(res.status, 200);
    const d = await res.json();
    assert.ok(d.posts.length > 0, "hay posts");
    assert.ok(d.historias.length > 0, "hay historias");
    assert.ok(d.anuncio, "hay anuncio");
    for (const p of d.posts) {
      assert.ok(p.caption && p.caption.length > 0, "caption armado como en producción");
      assert.ok(p.prompt, "sin imagen todavía, trae el prompt de Gemini");
      assert.ok(p.pasos.some(([quien]) => quien === "Sale de verdad"));
    }
    // Con el sistema en pausa, el simulador lo dice y nada sale.
    assert.equal(d.pausado, true);
    assert.match(d.posts[0].pasos.at(-1)[1], /pausa/);
    assert.equal(d.respuestas.length, COMENTARIOS_DE_PRUEBA.length);
    assert.equal(llamadas, 0, "no se llamó a ninguna API externa");
  } finally {
    globalThis.fetch = original;
  }
});


test("Simulador: un carrusel ya publicado cuenta como repetido, la cola vieja sin historias usa el plan, y la ruta vieja de imagen funciona", async () => {
  const { CONTROL, kv } = kvDe();
  const env = { CONTROL };
  await worker.fetch(new Request("http://local/api/pausa", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pausar: true }) }), env);
  const semana = (await (await worker.fetch(new Request("http://local/api/estado"), env)).json()).semana;
  // Cola como la de producción: sin historias, un post marcado publicado y la pieza del anuncio con la ruta vieja.
  const todos = await almacenMemoria.listarTrabajos(semana);
  await almacenMemoria.borrarTrabajos(todos.filter((t) => String(t.tema).startsWith("Historia · ")).map((t) => t.id));
  const trabajos = await almacenMemoria.listarTrabajos(semana);
  const post = trabajos.find((t) => t.tipo === "publicacion");
  const pieza = trabajos.find((t) => t.tipo === "pieza_anuncio");
  await almacenMemoria.guardarTrabajos(trabajos.map((t) => (t.id === post.id ? { ...t, estado: "publicado" } : t.id === pieza.id ? { ...t, imagen: "api/imagen/" + t.id } : t)), { reemplazar: true });
  kv.set("imagen:" + pieza.id, JSON.stringify({ mime: "image/jpeg", data: "/9j/4AAQ" }));
  kv.set("metricas:historial", JSON.stringify([{ trabajoId: "t5", fechaISO: new Date(Date.now() - 864e5).toISOString(), tema: post.tema, formato: "carrusel", mediaId: "1", link: "https://www.instagram.com/solvatek.cl/" }]));
  const d = await (await worker.fetch(new Request("http://local/api/simulador"), env)).json();
  const p = d.posts.find((x) => x.tema === post.tema);
  const paso = (nombre) => p.pasos.find(([q]) => q === nombre);
  assert.match(paso("Ya publicado")[1], /salió 1 vez/);
  assert.match(paso("Publicador: repetido")[1], /ya salió/, "el carrusel publicado se detecta como post repetido");
  assert.equal(d.historiasDelPlan, true);
  assert.ok(d.historias.length > 0, "se simulan las historias del plan");
  assert.equal(d.anuncio.imagen, "/media/" + pieza.id);
  const img = await worker.fetch(new Request("http://local/api/imagen/" + pieza.id), env);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get("content-type"), "image/jpeg");
});
