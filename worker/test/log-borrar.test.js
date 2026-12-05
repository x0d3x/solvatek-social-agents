import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { registrarLog, exportarLog, borrarLog, listarLog, _vaciarLog } from "../src/log.js";

beforeEach(() => { _vaciarLog(); });

test("Log: se exporta completo y solo se borra lo descargado", async () => {
  for (const n of [1, 2, 3]) await registrarLog({}, { tipo: "sistema", accion: "ronda " + n });
  const { registros, hastaId } = await exportarLog({});
  assert.deepEqual(registros.map((r) => r.accion), ["ronda 1", "ronda 2", "ronda 3"], "del más antiguo al más nuevo");
  await registrarLog({}, { tipo: "sistema", accion: "entró después de descargar" });
  assert.equal(await borrarLog({}, hastaId), 3);
  assert.deepEqual((await listarLog({})).map((r) => r.accion), ["entró después de descargar"]);
});

test("Log: borrar exige haber descargado antes (hastaId)", async () => {
  await registrarLog({}, { tipo: "sistema", accion: "algo" });
  const r = await worker.fetch(new Request("http://local/api/log/borrar", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }), {});
  assert.equal(r.status, 400);
  const exp = await (await worker.fetch(new Request("http://local/api/log/exportar"), {})).json();
  assert.ok(exp.registros.length >= 1);
  const ok = await (await worker.fetch(new Request("http://local/api/log/borrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ hastaId: exp.hastaId }) }), {})).json();
  assert.ok(ok.ok);
  assert.ok(!(await listarLog({})).some((x) => x.accion === "algo"));
});
