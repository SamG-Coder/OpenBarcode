import { decode } from "../frame.js";
import { get, esc, modal, safe, warn } from "./ui.js";

// Wait for the label to leave the camera before accepting the same value.
// USB scanners and manual submissions are explicit and bypass this latch.
export function bindCapture(submit) {
  const video = get("preview"),
    camera = get("start-camera"),
    hint = get("camera-hint");
  let stream,
    version = 0,
    active = false;
  function stop() {
    version++;
    active = false;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
    get("camera-area").hidden = true;
    camera.querySelector("span").textContent = "Start camera";
  }
  async function consume(results) {
    if (results.length === 1) {
      await submit(results[0].text, results[0].format);
      return;
    }
    stop();
    modal(
      "Choose a reading",
      '<div class="list">' +
        results
          .map(
            (r, i) =>
              '<div class="modal-item"><button type="button" data-read="' +
              i +
              '">' +
              esc(r.text) +
              "<small>" +
              esc(r.format) +
              "</small></button></div>",
          )
          .join("") +
        "</div>",
    );
    document.querySelectorAll("[data-read]").forEach(
      (b) =>
        (b.onclick = safe(async () => {
          const r = results[+b.dataset.read];
          await submit(r.text, r.format);
          get("popup").close();
        })),
    );
  }
  camera.onclick = safe(async () => {
    if (active) {
      stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia)
      throw Error("Camera access needs HTTPS and a supported browser.");
    get("stock-error").hidden = true;
    const id = ++version;
    active = true;
    camera.querySelector("span").textContent = "Cancel camera";
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
        audio: false,
      });
      if (id !== version) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = media;
      video.srcObject = media;
      await video.play();
      if (id !== version) return;
      get("camera-area").hidden = false;
      camera.querySelector("span").textContent = "Stop camera";
      let i = 0,
        last = "",
        absent = 0;
      while (id === version) {
        const started = performance.now();
        const results = await decode(
          video,
          video.videoWidth,
          video.videoHeight,
          true,
          i++,
        );
        if (id !== version) return;
        if (results.length) {
          absent = 0;
          if (last !== results[0].text) {
            await consume(results);
            last = results[0].text;
            if (id !== version) return;
            hint.textContent = "Read · Move to the next label";
          }
        } else if (++absent >= 9) {
          last = "";
          hint.textContent = "Scan " + get("scan-label").textContent;
        }
        await new Promise((r) =>
          setTimeout(r, Math.max(0, 80 - (performance.now() - started))),
        );
      }
    } catch (e) {
      if (id !== version) return;
      stop();
      warn(
        e.name === "NotAllowedError"
          ? "Camera access was denied. Allow access or use the scan field."
          : e,
      );
    }
  });
  get("stop-camera").onclick = stop;
  get("upload-code").onclick = () => {
    stop();
    get("image").click();
  };
  get("image").onchange = safe(async (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 32 * 1024 * 1024)
      throw Error("Choose an image smaller than 32 MB.");
    const img = new Image(),
      id = version;
    img.src = URL.createObjectURL(file);
    try {
      await img.decode();
      const reads = await decode(
        img,
        img.naturalWidth,
        img.naturalHeight,
        false,
      );
      if (id !== version) return;
      if (!reads.length)
        throw Error("No barcode found. Try a closer crop or enter the value.");
      await consume(reads);
    } finally {
      URL.revokeObjectURL(img.src);
    }
  });
  window.addEventListener("pagehide", stop);
  document.addEventListener("stop-scanning", stop);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  return stop;
}
