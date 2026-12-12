import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".wasm": "application/wasm",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
};
const port = Number(process.env.PORT || 4141);
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/OpenBarcode") {
      res.writeHead(301, { Location: "/OpenBarcode/" }).end();
      return;
    }
    const path = url.pathname.replace(/^\/(OpenBarcode\/)?/, "");
    if (!/^(?:[a-z0-9-]+\/)?[\w.-]*$/i.test(path)) throw Error();
    if (path && !path.endsWith("/") && !extname(path)) {
      res.writeHead(301, { Location: url.pathname + "/" }).end();
      return;
    }
    const name = path === "" || path.endsWith("/") ? path + "index.html" : path;
    if (!types[extname(name)]) throw Error();
    const data = await readFile("dist/" + name);
    res
      .writeHead(200, {
        "Content-Type": types[extname(name)],
        "Cache-Control": "no-cache",
      })
      .end(data);
  } catch {
    res.writeHead(404).end();
  }
}).listen(port, "127.0.0.1", () =>
  console.log("http://127.0.0.1:" + port + "/OpenBarcode/"),
);
