import { write, call } from "../engine.js";
import { bind } from "./model.js";

let catalog;
export const formats = () => (catalog ??= call("formats"));
const cache = new Map();
function cached(key, make) {
  if (cache.has(key)) return cache.get(key);
  const promise = make().catch((e) => {
    cache.delete(key);
    throw e;
  });
  if (cache.size >= 48) cache.delete(cache.keys().next().value);
  cache.set(key, promise);
  return promise;
}
async function load(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}
async function resolve(i, data, row) {
  if (i.kind === "image")
    return { image: await cached(i.src, () => load(i.src)) };
  if (!["text", "barcode"].includes(i.kind)) return {};
  const value = bind(i.text, data.headers, data.rows[row]);
  if (i.kind === "text")
    return { value: i.upper ? value.toUpperCase() : value };
  if (!value.trim()) throw Error("The barcode field is empty.");
  const key = JSON.stringify([i.format, value, i.margin, i.ink, i.ecc]);
  return cached(key, async () => {
    const sym = (await formats()).find((f) => f.id === i.format);
    if (!sym) throw Error("Choose a supported barcode.");
    const bytes = await write(
      i.format,
      value,
      {
        scale: 4,
        margin: i.margin,
        height: 44,
        ecc: i.ecc || "M",
        foreground: i.ink
          .slice(1)
          .match(/../g)
          .map((v) => parseInt(v, 16)),
      },
      "svg",
    );
    const url = URL.createObjectURL(
      new Blob([bytes], { type: "image/svg+xml" }),
    );
    try {
      return { image: await load(url), stretch: sym.group.startsWith("1D") };
    } finally {
      URL.revokeObjectURL(url);
    }
  });
}
function drawText(c, i, value, w, h) {
  const lines = value.split(/\r?\n/);
  const font =
    (i.italic ? "italic " : "") +
    (i.bold ? "750 " : "450 ") +
    "100px " +
    JSON.stringify(i.font).replace('"monospace"', "monospace");
  c.font = font;
  const maxWidth = lines.reduce(
    (best, t) => Math.max(best, c.measureText(t).width),
    1,
  );
  const scale = Math.min(
    (i.size * 25.4) / 72 / 100,
    w / maxWidth,
    h / (lines.length * 114),
  );
  c.scale(scale, scale);
  c.textBaseline = "middle";
  c.textAlign = ["left", "right", "center"].includes(i.align)
    ? i.align
    : "left";
  const x =
    (c.textAlign === "center" ? w / 2 : c.textAlign === "right" ? w : 0) /
    scale;
  lines.forEach((t, n) =>
    c.fillText(t, x, h / 2 / scale + (n - (lines.length - 1) / 2) * 114 + 3),
  );
}
function element(c, i, r) {
  c.save();
  c.translate(i.x + i.w / 2, i.y + i.h / 2);
  c.rotate((i.rotation * Math.PI) / 180);
  const [w, h] = i.rotation % 180 ? [i.h, i.w] : [i.w, i.h];
  c.translate(-w / 2, -h / 2);
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  c.fillStyle = c.strokeStyle = i.ink;
  if (r.error) {
    c.fillStyle = "#fff0ee";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#a51816";
    drawText(
      c,
      { font: "Inter", size: 9, align: "center" },
      "Check " + i.kind,
      w,
      h,
    );
  } else if (r.image) {
    const im = r.image,
      k = Math.min(w / im.width, h / im.height);
    const dw = r.stretch ? w : im.width * k,
      dh = r.stretch ? h : im.height * k;
    c.imageSmoothingEnabled = i.kind !== "barcode";
    if (i.kind === "barcode") {
      c.fillStyle = "white";
      c.fillRect(0, 0, w, h);
    }
    c.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh);
  } else if (i.kind === "text") drawText(c, i, r.value, w, h);
  else {
    c.beginPath();
    const edge = i.outline ? Math.min(i.weight || 0.4, w / 2, h / 2) : 0;
    if (i.kind === "ellipse")
      c.ellipse(
        w / 2,
        h / 2,
        (w - edge) / 2,
        (h - edge) / 2,
        0,
        0,
        Math.PI * 2,
      );
    else
      c.roundRect(
        edge / 2,
        edge / 2,
        w - edge,
        h - edge,
        Math.max(0, Number(i.radius) || 0),
      );
    if (edge) {
      c.lineWidth = edge;
      c.stroke();
    } else c.fill();
  }
  c.restore();
}
export async function prepare(doc, data, row, strict = false) {
  return Promise.all(
    doc.items.map(async (i) => {
      if (i.hidden) return {};
      try {
        return await resolve(i, data, row);
      } catch (e) {
        const error = "Row " + (row + 1) + " · " + i.kind + " — " + e.message;
        if (strict) throw Error(error);
        return { error };
      }
    }),
  );
}
export function paint(canvas, doc, resources) {
  const c = canvas.getContext("2d", { alpha: false });
  c.setTransform(canvas.width / doc.w, 0, 0, canvas.height / doc.h, 0, 0);
  c.fillStyle = doc.bg;
  c.fillRect(0, 0, doc.w, doc.h);
  doc.items.forEach((i, n) => {
    if (!i.hidden && resources[n]) element(c, i, resources[n]);
  });
}
export async function raster(doc, data, row, dpi) {
  const canvas = document.createElement("canvas");
  const w = Math.round((doc.w * dpi) / 25.4),
    h = Math.round((doc.h * dpi) / 25.4);
  if (w * h > 16000000 || Math.max(w, h) > 10000)
    throw Error("Reduce the resolution or label size.");
  canvas.width = w;
  canvas.height = h;
  await document.fonts.ready;
  paint(canvas, doc, await prepare(doc, data, row, true));
  return canvas;
}
