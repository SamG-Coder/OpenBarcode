import { call } from "./engine.js";
const get = (id) => document.getElementById(id);
const video = get("video"),
  status = get("status"),
  camera = get("camera"),
  upload = get("upload"),
  drop = get("drop");
const canvas = document.createElement("canvas"),
  ctx = canvas.getContext("2d", { willReadFrequently: true });
let stream,
  session = 0,
  source;
export function stop() {
  ++session;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  camera.querySelector("span").textContent = "Start camera";
  get("capture").hidden = true;
  if (upload.hidden) get("prompt").hidden = false;
}
function clear() {
  stop();
  if (source) URL.revokeObjectURL(source);
  source = null;
  upload.hidden = true;
  get("file").value = "";
  get("prompt").hidden = false;
  get("results").replaceChildren();
  status.textContent = "Your decoded data will appear here.";
}
function display(reads) {
  get("results").replaceChildren(
    ...reads.map((read) => {
      const result = document.createElement("div");
      result.className = "result";
      const name = document.createElement("strong"),
        value = document.createElement("p"),
        copy = document.createElement("button");
      name.textContent = read.format;
      value.textContent = read.text;
      copy.textContent = "Copy text";
      copy.className = "link";
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(read.text);
          copy.textContent = "Copied";
        } catch {
          copy.textContent = "Select the text above to copy";
        }
      };
      result.append(name, value, copy);
      return result;
    }),
  );
  status.textContent = reads.length
    ? "Decoded locally."
    : "No readable code found. Try cropping closer or improving the contrast.";
}
async function decode(image, w, h, live, index = 0) {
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
async function open(file) {
  if (!file) return;
  clear();
  const ticket = session;
  status.textContent = "Reading " + file.name + "…";
  try {
    if (file.size > 32 * 1024 * 1024) throw Error("Choose a file under 32 MB.");
    let reads;
    if (/\.stl$/i.test(file.name)) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      reads = await call("mesh", [bytes], [bytes.buffer]);
    } else {
      if (!file.type.startsWith("image/"))
        throw Error("Choose an image or binary STL file.");
      source = URL.createObjectURL(file);
      upload.src = source;
      await upload.decode();
      if (ticket !== session) return;
      get("prompt").hidden = true;
      upload.hidden = false;
      reads = await decode(
        upload,
        upload.naturalWidth,
        upload.naturalHeight,
        false,
      );
    }
    if (ticket === session) display(reads);
  } catch (e) {
    if (ticket === session) status.textContent = e.message;
  }
}
async function capture() {
  if (stream) {
    clear();
    return;
  }
  clear();
  const ticket = session;
  try {
    if (!navigator.mediaDevices?.getUserMedia)
      throw Error("Camera access needs HTTPS and a supported browser.");
    status.textContent = "Waiting for camera permission…";
    const media = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
      audio: false,
    });
    if (ticket !== session) {
      media.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = media;
    video.srcObject = media;
    await video.play();
    if (ticket !== session) return;
    get("prompt").hidden = true;
    get("capture").hidden = false;
    camera.querySelector("span").textContent = "Stop camera";
    status.textContent = "Center one barcode in the frame and hold still.";
    // Only one frame in flight. No queue when decoding takes longer than capture.
    let index = 0;
    while (ticket === session && stream) {
      const started = performance.now();
      const reads = await decode(
        video,
        video.videoWidth,
        video.videoHeight,
        true,
        index++,
      );
      if (ticket !== session) return;
      if (reads.length) {
        stop();
        display(reads);
        return;
      }
      await new Promise((r) =>
        setTimeout(r, Math.max(0, 50 - (performance.now() - started))),
      );
    }
  } catch (e) {
    if (ticket === session) {
      stop();
      status.textContent =
        e.name === "NotAllowedError"
          ? "Camera permission was denied. Allow access or choose an image."
          : e.message;
    }
  }
}
get("choose").onclick = () => get("file").click();
get("file").onchange = (e) => open(e.target.files[0]);
get("clear").onclick = clear;
camera.onclick = capture;
drop.ondragover = (e) => {
  e.preventDefault();
  drop.classList.add("active");
};
drop.ondragleave = () => drop.classList.remove("active");
drop.ondrop = (e) => {
  e.preventDefault();
  drop.classList.remove("active");
  open(e.dataTransfer.files[0]);
};
document.addEventListener("paste", (e) => {
  if (location.hash === "#scan") open(e.clipboardData.files[0]);
});
window.addEventListener("pagehide", stop);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && stream) clear();
});
clear();
