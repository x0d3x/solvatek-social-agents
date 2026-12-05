import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker, { simularProduccion } from "../src/index.js";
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

test("Simulador: entrar no simula; cada botón arma una semana distinta y genera sus imágenes sin publicar nada", async () => {
  const { CONTROL, kv } = kvDe();
  const motores = [];
  // Motor de imágenes de mentira (respaldo FLUX): devuelve un JPEG.
  const env = { CONTROL, AI: { run: async (_m, o) => { motores.push(o.prompt); return { image: "/9j/4AAQ" }; } } };
  const original = globalThis.fetch;
  let llamadasMeta = 0;
  globalThis.fetch = async () => { llamadasMeta++; return new Response("{}"); };
  try {
    await worker.fetch(new Request("http://local/api/pausa", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pausar: true }) }), env);
    const vacia = await (await worker.fetch(new Request("http://local/api/simulador"), env)).json();
    assert.equal(vacia.simulacion, null, "entrar a la pestaña no simula");

    const nueva = async () => (await (await worker.fetch(new Request("http://local/api/simulador/nueva", { method: "POST" }), env)).json()).simulacion;
    const s1 = await nueva();
    assert.ok(s1.posts.length > 0 && s1.historias.length > 0 && s1.anuncio, "posts, historias y anuncio");
    assert.equal(s1.pausado, true);
    const pendientes = [...s1.posts, ...s1.historias, s1.anuncio].filter((p) => p.imagenPendiente);
    assert.ok(pendientes.length >= 4, "historias y anuncio esperan imagen nueva");
    for (const p of pendientes) {
      const r = await (await worker.fetch(new Request("http://local/api/simulador/imagen", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: p.clave }) }), env)).json();
      assert.ok(r.ok, JSON.stringify(r));
      assert.match(r.pieza.imagen, /^\/media\/sim-/);
      assert.equal(r.pieza.pasos.find(([q]) => q.startsWith("Diseñador"))[2], true);
      assert.match(r.pieza.pasos.find(([q]) => q === "Publicador: formato")[1], /JPEG, sale tal cual/);
      const img = await worker.fetch(new Request("http://local" + r.pieza.imagen), env);
      assert.equal(img.status, 200);
    }
    assert.equal(motores.length, pendientes.length, "una imagen por pieza, con el prompt de producción");
    const guardada = (await (await worker.fetch(new Request("http://local/api/simulador"), env)).json()).simulacion;
    assert.equal(guardada.id, s1.id);
    assert.ok([...guardada.posts, ...guardada.historias, guardada.anuncio].every((p) => !p.imagenPendiente));

    const s2 = await nueva();
    assert.notEqual(s2.semana, s1.semana, "otra semana del plan");
    assert.notDeepEqual(s2.posts.map((p) => p.tema), s1.posts.map((p) => p.tema), "otros temas");
    assert.ok(![...kv.keys()].some((k) => k.startsWith("imagen:sim-" + s1.id)), "las imágenes de la simulación anterior se borran");
    assert.equal(llamadasMeta, 0, "no se llamó a Meta ni a Gemini");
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
  await worker.fetch(new Request("http://local/api/estado"), env); // la cola se relee desde el almacén
  const d = await simularProduccion(env);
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

test("Simulador: con todo en pausa activa los agentes solo en la simulación y muestra lo que se publicaría", async () => {
  const { AGENTES } = await import("../src/cola.js");
  const todos = AGENTES.map((a) => a.id);
  const { CONTROL, kv } = kvDe({ pausado: "1", agentes_pausados: JSON.stringify(todos) });
  const env = { CONTROL, AI: { run: async () => ({ image: "/9j/4AAQ" }) } };
  await worker.fetch(new Request("http://local/api/estado"), env);
  const s = (await (await worker.fetch(new Request("http://local/api/simulador/nueva", { method: "POST" }), env)).json()).simulacion;
  assert.ok(s.agentes.every((a) => a.enPausa), "en producción siguen en pausa");
  assert.deepEqual(s.agentes.map((a) => a.id).sort(), ["disenador", "guardian", "historias", "interaccion", "orquestador", "publicador", "publicidad", "redactor", "seo", "vigia"]);
  assert.equal(s.produccionHoy, "el sistema está en pausa");
  assert.match(s.vigiaNota, /falta el token/);
  const paso = (p, n) => p.pasos.find(([q]) => q === n);
  assert.ok(s.posts.every((p) => paso(p, "Cadena de agentes")), "cada post pasa por la cadena de agentes");
  let final = s;
  for (const p of [...s.posts, ...s.historias, s.anuncio].filter((x) => x.imagenPendiente)) {
    const r = await (await worker.fetch(new Request("http://local/api/simulador/imagen", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: p.clave }) }), env)).json();
    assert.ok(r.ok && r.simulacion, JSON.stringify(r).slice(0, 300));
    final = r.simulacion;
  }
  for (const p of [...final.posts, ...final.historias]) {
    assert.match(paso(p, "Cadena de agentes")[1], /→ Publicador$/, p.tema + ": " + paso(p, "Cadena de agentes")[1]);
    assert.equal(paso(p, "Se publicaría")[2], true, p.tema + ": " + paso(p, "Se publicaría")[1]);
    assert.ok(!paso(p, "Sale de verdad"));
  }
  assert.match(paso(final.anuncio, "Cadena de agentes")[1], /Publicidad te pide aprobarlo/);
  // Las pausas reales no cambian.
  assert.equal(kv.get("pausado"), "1");
  assert.deepEqual(JSON.parse(kv.get("agentes_pausados")), todos);
});

test("Simulador: con token de Meta activa lo necesario pero no publica nada (solo lecturas) ni toca la cola real", async () => {
  const { CONTROL, kv } = kvDe({ pausado: "1", "clave:instagram": "token-de-prueba" });
  const env = { CONTROL, AI: { run: async () => ({ image: "/9j/4AAQ" }) } };
  const original = globalThis.fetch;
  const llamadas = [];
  globalThis.fetch = async (url, o = {}) => { llamadas.push({ url: String(url), metodo: (o.method || "GET").toUpperCase() }); return new Response("{}"); };
  try {
    const semana = (await (await worker.fetch(new Request("http://local/api/estado"), env)).json()).semana;
    const antes = JSON.stringify(await almacenMemoria.listarTrabajos(semana));
    const s = (await (await worker.fetch(new Request("http://local/api/simulador/nueva", { method: "POST" }), env)).json()).simulacion;
    for (const p of [...s.posts, ...s.historias, s.anuncio].filter((x) => x.imagenPendiente))
      await worker.fetch(new Request("http://local/api/simulador/imagen", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clave: p.clave }) }), env);
    const meta = llamadas.filter((l) => l.url.includes("graph.facebook.com"));
    assert.ok(meta.length > 0, "el Vigía leyó la cuenta");
    assert.ok(meta.every((l) => l.metodo === "GET"), "a Meta solo se le leen datos: " + JSON.stringify(meta.filter((l) => l.metodo !== "GET")));
    assert.ok(!meta.some((l) => /media_publish|\/photos|\/feed|\/campaigns|\/ads\b/.test(l.url)), "ninguna ruta de publicación ni de anuncios");
    assert.equal(JSON.stringify(await almacenMemoria.listarTrabajos(semana)), antes, "la cola real queda igual");
    assert.equal(kv.get("pausado"), "1");
  } finally {
    globalThis.fetch = original;
  }
});
