// Servidor local de desarrollo: sirve el panel y la misma API del Worker.
// Uso: node worker/servidor-local.js  ->  http://127.0.0.1:8787
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import worker from "./src/index.js";

const raiz = fileURLToPath(new URL("../panel/", import.meta.url));
const tipos = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".json": "application/json" };

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname.startsWith("/api/")) {
    const cuerpo = await new Promise((resolve) => {
      let d = "";
      req.on("data", (c) => (d += c));
      req.on("end", () => resolve(d));
    });
    const respuesta = await worker.fetch(
      new Request("http://local" + url.pathname, {
        method: req.method,
        headers: { "content-type": "application/json" },
        body: req.method === "POST" ? cuerpo : undefined,
      }),
      {}
    );
    res.writeHead(respuesta.status, { "content-type": "application/json; charset=utf-8" });
    res.end(await respuesta.text());
    return;
  }
  const ruta = normalize(join(raiz, url.pathname === "/" ? "index.html" : url.pathname));
  if (!ruta.startsWith(raiz)) { res.writeHead(403); res.end("no"); return; }
  try {
    const datos = await readFile(ruta);
    res.writeHead(200, { "content-type": tipos[extname(ruta)] || "application/octet-stream" });
    res.end(datos);
  } catch {
    res.writeHead(404); res.end("no encontrado");
  }
});

servidor.listen(8787, "127.0.0.1", () => console.log("Panel local en http://127.0.0.1:8787"));
