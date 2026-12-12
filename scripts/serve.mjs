import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".wasm": "application/wasm",
  ".css": "text/css",
  ".woff2": "font/woff2",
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
    const name =
      url.pathname.replace(/^\/(OpenBarcode\/)?/, "") || "index.html";
    if (!/^[\w.-]+$/.test(name) || !types[extname(name)]) throw new Error();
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
