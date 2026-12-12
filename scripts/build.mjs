import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { build } from "esbuild";
import { rustLicenses } from "./licenses.mjs";
const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit" });
mkdirSync("dist", { recursive: true });
if (!process.argv.includes("--web-only")) {
  run("cargo", [
    "build",
    "--workspace",
    "--locked",
    "--release",
    "--target",
    "wasm32-unknown-unknown",
  ]);
  run("wasm-bindgen", [
    "target/wasm32-unknown-unknown/release/openbarcode.wasm",
    "--target",
    "web",
    "--out-dir",
    "dist",
  ]);
  run("wasm-bindgen", [
    "target/wasm32-unknown-unknown/release/stocktake.wasm",
    "--target",
    "web",
    "--out-dir",
    "dist",
    "--out-name",
    "tables",
  ]);
}
for (const name of ["inter", "manrope"]) {
  copyFileSync(
    "node_modules/@fontsource-variable/" +
      name +
      "/files/" +
      name +
      "-latin-wght-normal.woff2",
    "dist/" + name + ".woff2",
  );
}
for (const name of ["style.css", "worker.js", "logo.svg", "preview.png"])
  copyFileSync("web/" + name, "dist/" + name);
copyFileSync("web/labels/labels.css", "dist/labels.css");
copyFileSync("web/labels/print-worker.js", "dist/print-worker.js");
copyFileSync("web/stock/stock.css", "dist/stock.css");
copyFileSync("web/stock/table-worker.js", "dist/table-worker.js");
const { generatePages } = await import("./pages.mjs");
generatePages();
await build({
  entryPoints: {
    labels: "web/labels/main.js",
    app: "web/app.js",
    stock: "web/stock/main.js",
  },
  bundle: true,
  splitting: true,
  format: "esm",
  target: "es2022",
  minify: true,
  outdir: "dist",
});
const notices = [
  "idb",
  "lucide",
  "three",
  "@fontsource-variable/inter",
  "@fontsource-variable/manrope",
].map(
  (name) =>
    name + "\n" + readFileSync("node_modules/" + name + "/LICENSE", "utf8"),
);
writeFileSync(
  "dist/licenses.txt",
  readFileSync("NOTICE", "utf8") +
    "\n" +
    notices.join("\n") +
    "\n" +
    rustLicenses(),
);
