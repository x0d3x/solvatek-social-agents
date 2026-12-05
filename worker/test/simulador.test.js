import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { simularRespuestas, COMENTARIOS_DE_PRUEBA } from "../src/simulador.js";
import { _vaciarMemoria } from "../src/almacen.js";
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
