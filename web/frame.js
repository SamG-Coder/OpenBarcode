import { call } from "./engine.js";
const canvas = document.createElement("canvas"),
  ctx = canvas.getContext("2d", { willReadFrequently: true });
export async function decode(image, w, h, live, index = 0) {
  const ratio = Math.min(
    1,
    (live ? 640 : 8192) / Math.max(w, h),
    Math.sqrt(16777216 / (w * h)),
  );
  const width = Math.round(w * ratio),
    height = Math.round(h * ratio);
  if (width < 8 || height < 8) throw Error("This image is too small to read.");
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  const data = new Uint8Array(
    ctx.getImageData(0, 0, width, height).data.buffer,
  );
  return call(
    live ? "camera" : "scan",
    [data, width, height, live ? index : false],
    [data.buffer],
  );
}
