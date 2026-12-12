// Produce the committed social card from the local logo, font and a real QR.
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { initSync, write } from "../dist/openbarcode.js";
import { origin } from "../web/pages.js";
initSync({ module: readFileSync("dist/openbarcode_bg.wasm") });
const qr = new TextDecoder().decode(
  write("qrcode", origin, '{"scale":10}', "svg"),
);
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "msedge" : undefined,
});
try {
  const p = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  const font = readFileSync("dist/manrope.woff2").toString("base64");
  await p.setContent(`<style>@font-face{font-family:Manrope;src:url(data:font/woff2;base64,${font});font-weight:200 800}
 body{margin:0;background:#f5f6fd;color:#161b32;font:800 46px Manrope;letter-spacing:-2px;display:grid;grid-template-columns:690px auto;align-items:center;height:100vh;overflow:hidden}
 main{padding-left:80px}header{display:flex;align-items:center;gap:15px}header svg{width:66px}
 h1{font-size:81px;line-height:1.1;letter-spacing:-4px;margin:60px 0 26px}b{color:#5946ed}p{font-size:32px;font-weight:600;letter-spacing:-1px;color:#555f78}
 aside{height:100%;display:grid;place-items:center;background:radial-gradient(#ccc9f3 2px,transparent 2px) 0 0/24px 24px}
 aside svg{border-radius:26px;box-shadow:0 24px 60px #4331b327}
 </style><main><header>${readFileSync("web/logo.svg", "utf8")}OpenBarcode</header><h1>Generate.<br>Scan. <b>Count.</b></h1><p>Barcode tools in your browser</p></main><aside>${qr}</aside>`);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: "web/preview.png" });
} finally {
  await browser.close();
}
