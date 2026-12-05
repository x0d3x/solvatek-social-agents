import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { archivarImagenes, imagenEnUso, rutaArchivo, ARCHIVO } from "../src/archivo.js";
import { _vaciarLog } from "../src/log.js";

beforeEach(() => _vaciarLog());

function kvFalso(inicial = {}) {
  const kv = new Map(Object.entries(inicial));
  return {
    kv,
    env: { CONTROL: {
      get: async (k) => kv.get(k) ?? null,
      put: async (k, v) => void kv.set(k, v),
      delete: async (k) => void kv.delete(k),
      list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
    } },
  };
}
const img = (mime = "image/png") => JSON.stringify({ mime, data: "aGVsbG8=" });
const S = "2026-11-30";
const trabajos = [
  { id: S + "-t1", semana: S, tema: "A", tipo: "pieza_imagen", estado: "aprobado" },
  { id: S + "-t5", semana: S, tema: "A", tipo: "publicacion", estado: "publicado" },
  { id: S + "-t6", semana: S, tema: "B", tipo: "pieza_imagen", estado: "aprobado" },
  { id: S + "-t10", semana: S, tema: "B", tipo: "publicacion", estado: "esperando_aprobacion" },
];

test("solo deja de estar en uso la imagen de un post publicado o rechazado", () => {
  assert.equal(imagenEnUso(S + "-t1", trabajos), false);
  assert.equal(imagenEnUso(S + "-t6", trabajos), true);
  assert.equal(imagenEnUso("desconocido", trabajos), false);
  assert.equal(rutaArchivo(S + "-t1", "image/jpeg"), `imagenes/${S}/${S}-t1.jpg`);
});

test("archiva en GitHub y recién entonces borra de Cloudflare; lo pendiente se queda", async () => {
  const { kv, env } = kvFalso({ ["imagen:" + S + "-t1"]: img(), ["imagen:" + S + "-t6"]: img(), "img:prueba": "x" });
  const subidas = [];
  const fetchFn = async (url, op) => { subidas.push({ url, cuerpo: JSON.parse(op.body), auth: op.headers.authorization }); return new Response("{}", { status: 201 }); };
  const quitadas = [];
  const r = await archivarImagenes(env, { token: "tok", listarTrabajos: async () => trabajos, quitarImagenes: async (ids) => quitadas.push(...ids), fetchFn });
  assert.equal(r.archivadas.length, 1);
  assert.deepEqual(r.enUso, [S + "-t6"]);
  assert.equal(subidas.length, 1);
  assert.match(subidas[0].url, new RegExp(`/repos/${ARCHIVO.repo}/contents/imagenes/${S}/${S}-t1.png$`));
  assert.equal(subidas[0].cuerpo.branch, ARCHIVO.rama);
  assert.equal(subidas[0].cuerpo.content, "aGVsbG8=");
  assert.equal(kv.has("imagen:" + S + "-t1"), false, "borrada de Cloudflare");
  assert.equal(kv.has("imagen:" + S + "-t6"), true, "la pendiente se queda");
  assert.equal(kv.has("img:prueba"), true, "las claves antiguas no se tocan");
  assert.deepEqual(quitadas, [S + "-t1"]);
  // Antes de 3 días no vuelve a correr.
  const otra = await archivarImagenes(env, { token: "tok", listarTrabajos: async () => trabajos, quitarImagenes: async () => {}, fetchFn });
  assert.match(otra.omitido, /3 días/);
});

test("si GitHub falla, la imagen NO se borra y se reintenta en 6 horas", async () => {
  const { kv, env } = kvFalso({ ["imagen:" + S + "-t1"]: img() });
  const fetchFn = async () => new Response(JSON.stringify({ message: "Bad credentials" }), { status: 401 });
  const ahora = new Date("2026-12-05T12:00:00Z");
  const r = await archivarImagenes(env, { token: "tok", listarTrabajos: async () => trabajos, quitarImagenes: async () => assert.fail("no debe quitar"), fetchFn, ahora });
  assert.equal(r.ok, false);
  assert.match(r.fallidas[0].error, /401: Bad credentials/);
  assert.equal(kv.has("imagen:" + S + "-t1"), true);
  const antes = await archivarImagenes(env, { token: "tok", listarTrabajos: async () => trabajos, quitarImagenes: async () => {}, fetchFn, ahora: new Date(ahora.getTime() + 5 * 3600000) });
  assert.ok(antes.omitido);
  const despues = await archivarImagenes(env, { token: "tok", listarTrabajos: async () => trabajos, quitarImagenes: async () => {}, fetchFn, ahora: new Date(ahora.getTime() + 7 * 3600000) });
  assert.ok(!despues.omitido);
});

test("sin token de GitHub no se archiva ni se borra nada", async () => {
  const { kv, env } = kvFalso({ ["imagen:" + S + "-t1"]: img() });
  const r = await archivarImagenes(env, { token: null, listarTrabajos: async () => trabajos, quitarImagenes: async () => {}, fetchFn: async () => assert.fail("no llama a GitHub") });
  assert.match(r.omitido, /token de GitHub/);
  assert.equal(kv.has("imagen:" + S + "-t1"), true);
});

test("una imagen que ya estaba en GitHub (422) cuenta como archivada", async () => {
  const { kv, env } = kvFalso({ ["imagen:" + S + "-t1"]: img() });
  const fetchFn = async (url, op) => (op && op.method === "PUT" ? new Response("{}", { status: 422 }) : new Response("{}", { status: 200 }));
  const r = await archivarImagenes(env, { token: "tok", listarTrabajos: async () => trabajos, quitarImagenes: async () => {}, fetchFn });
  assert.equal(r.archivadas.length, 1);
  assert.equal(kv.has("imagen:" + S + "-t1"), false);
});
