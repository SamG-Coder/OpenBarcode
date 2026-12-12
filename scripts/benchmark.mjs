// Repeatable no-symbol workload. This measures engine time, excluding camera I/O.
import { readFileSync } from "node:fs";
import { initSync, scan, camera_frame } from "../dist/openbarcode.js";
initSync({ module: readFileSync("dist/openbarcode_bg.wasm") });
const width = 640,
  height = 480;
const frame = new Uint8Array(width * height * 4);
let seed = 137;
for (let i = 0; i < width * height; i++) {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  const light = (Math.sin((i % width) / 48) * 0.35 + 0.5) * 200 + (seed >>> 27);
  frame.set([light, light, light, 255], 4 * i);
}
function measure(label, fn, iterations) {
  const times = [];
  for (let i = 0; i < iterations + 8; i++) {
    const start = performance.now();
    const result = fn(i);
    if (i >= 8) times.push(performance.now() - start);
    if (result !== "[]")
      throw new Error("Unexpected decode on synthetic texture");
  }
  times.sort((a, b) => a - b);
  const q = (p) => +times[Math.ceil(times.length * p) - 1].toFixed(2);
  console.log(label, {
    iterations,
    medianMs: q(0.5),
    p95Ms: q(0.95),
    maxMs: q(1),
  });
}
measure("All detectors", () => scan(frame, width, height, true), 16);
measure("Streaming schedule", (i) => camera_frame(frame, width, height, i), 64);
