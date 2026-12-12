import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const expected = JSON.parse(
  readFileSync(new URL("payloads.json", import.meta.url), "utf8"),
);
test.beforeEach(async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("#download")).toBeEnabled({ timeout: 20000 });
});
async function download(page, format) {
  await page.selectOption("#output", format);
  await expect(page.locator("#download")).toBeEnabled();
  const pending = page.waitForEvent("download");
  await page.click("#download");
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(
    new RegExp("\\." + format.toLowerCase() + "$"),
  );
  return {
    name: file.suggestedFilename(),
    mimeType: { SVG: "image/svg+xml", PNG: "image/png", STL: "model/stl" }[
      format
    ],
    buffer: readFileSync(await file.path()),
  };
}

test("PNG, SVG and STL downloads return the original payload", async ({
  page,
}) => {
  await page.fill("#data", "Local barcode test 406");
  await page.selectOption("#ecc", "H");
  await page.click("#more");
  await page.fill("#fgtext", "#17112D");
  await page.click("#zoom");
  await expect(page.locator("#large")).toBeVisible();
  await page.keyboard.press("Escape");
  for (const fmt of ["PNG", "SVG", "STL"]) {
    const file = await download(page, fmt);
    if (fmt === "STL") {
      await expect(page.locator("#relief")).toBeVisible();
      await page.screenshot({ path: "test-results/stl-preview.png" });
    }
    await page.click("nav a[data-route='scan']");
    await page.setInputFiles("#file", file);
    await expect(page.locator("#results")).toContainText(
      "Local barcode test 406",
    );
    await page.click("nav a[data-route='generate']");
  }
});
test("formats, invalid input, recovery and theme", async ({ page }) => {
  await page.click("[data-id='ean13']");
  await page.fill("#data", "not digits");
  await expect(page.locator("#message")).toBeVisible();
  await expect(page.locator("#download")).toBeDisabled();
  await page.click("#reset");
  await expect(page.locator("#download")).toBeEnabled();
  await page.click("[data-id='all']");
  await expect(page.locator(".format")).toHaveCount(
    Object.keys(expected).length,
  );
  await page.fill("#search", "rgb");
  await page.locator(".format").click();
  const file = await download(page, "PNG");
  await page.click("nav a[data-route='scan']");
  await page.setInputFiles("#file", file);
  await expect(page.locator(".result p")).toHaveText([
    "Layer one",
    "Layer two",
    "Layer three",
  ]);
  await page.click("#theme");
  await expect(page.locator("html")).toHaveClass("dark");
});
test("format links select a mode without sharing any input", async ({
  page,
}) => {
  await page.click("footer a[href='#generate/rgbqr']");
  await expect(page.locator("#data")).toHaveValue(
    "Layer one\nLayer two\nLayer three",
  );
  await page.click("footer a[href='#generate/qrcode/stl']");
  await expect(page.locator("#relief")).toBeVisible();
  await page.fill("#data", "private-content");
  await page.selectOption("#output", "SVG");
  expect(new URL(page.url()).hash).toBe("#generate/qrcode/svg");
  await page.reload();
  await expect(page.locator("#data")).toHaveValue(expected.qrcode[0]);
  await expect(page.locator("#output")).toHaveValue("SVG");
});
test("mobile navigation and sizing", async ({ page }) => {
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    for (const hash of ["generate", "scan", "formats"]) {
      await page.click("nav a[data-route='" + hash + "']");
      await expect(page.locator("#" + hash)).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  }
});
test("camera consumes a live video track and releases it after decoding", async ({
  page,
}) => {
  await page.evaluate(async () => {
    const image = document.querySelector("#symbol");
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext("2d");
    function paint() {
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 640, 480);
      ctx.drawImage(image, 135, 55, 370, 370);
    }
    paint();
    const stream = canvas.captureStream(12);
    window.testStream = stream;
    setInterval(paint, 100);
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => stream,
    });
  });
  await page.click("nav a[data-route='scan']");
  await page.click("#camera");
  await expect(page.locator(".result p")).toHaveText(expected.qrcode[0], {
    timeout: 10000,
  });
  expect(
    await page.evaluate(() => window.testStream.getVideoTracks()[0].readyState),
  ).toBe("ended");
});
test("a tilted RGB camera frame returns every channel before a grayscale QR can win", async ({
  page,
}) => {
  await page.click("footer a[href='#generate/rgbqr']");
  await expect(page.locator("#data")).toHaveValue(expected.rgbqr.join("\n"));
  await expect(page.locator("#download")).toBeEnabled();
  const actual = await page.evaluate(async () => {
    const engine = await import("./openbarcode.js");
    await engine.default();
    const image = document.querySelector("#symbol");
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#eeeae8";
    ctx.fillRect(0, 0, 640, 480);
    ctx.translate(320, 240);
    ctx.rotate(Math.PI / 15);
    ctx.drawImage(image, -175, -175, 350, 350);
    const pixels = new Uint8Array(ctx.getImageData(0, 0, 640, 480).data.buffer);
    return JSON.parse(engine.camera_frame(pixels, 640, 480, 0)).map(
      (v) => v.text,
    );
  });
  expect(actual).toEqual(expected.rgbqr);
});

test("an angled label is found within the camera detector cycle", async ({
  page,
}) => {
  const report = await page.evaluate(async (expected) => {
    const engine = await import("./openbarcode.js");
    await engine.default();
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const formats = JSON.parse(engine.formats());
    const failures = [];
    for (const id of [
      "code128",
      "ean13",
      "qrcode",
      "datamatrix",
      "azteccode",
      "pdf417",
    ]) {
      const f = formats.find((f) => f.id === id);
      const bytes = engine.write(id, f.sample, '{"scale":6,"margin":6}', "svg");
      const img = new Image();
      img.src = URL.createObjectURL(
        new Blob([bytes], { type: "image/svg+xml" }),
      );
      await img.decode();
      const scale = Math.min(520 / img.naturalWidth, 350 / img.naturalHeight);
      ctx.save();
      ctx.fillStyle = "#eeeae8";
      ctx.fillRect(0, 0, 640, 480);
      ctx.translate(320, 240);
      ctx.rotate(Math.PI / 15);
      ctx.scale(scale, scale);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      ctx.restore();
      URL.revokeObjectURL(img.src);
      const pixels = new Uint8Array(
        ctx.getImageData(0, 0, 640, 480).data.buffer,
      );
      let hits = [];
      for (let pass = 0; pass < 8 && !hits.length; pass++) {
        hits = JSON.parse(engine.camera_frame(pixels, 640, 480, pass)).map(
          (v) => v.text,
        );
      }
      if (!expected[id].every((v) => hits.includes(v)))
        failures.push([id, hits]);
    }
    return failures;
  }, expected);
  expect(report).toEqual([]);
});
test("WASM renders and reads the complete clean PNG catalog", async ({
  page,
}) => {
  const report = await page.evaluate(async (expected) => {
    const engine = await import("./openbarcode.js");
    await engine.default();
    const formats = JSON.parse(engine.formats());
    const failures = [],
      times = [],
      writes = [];
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    for (const f of formats) {
      try {
        const start = performance.now();
        const bytes = engine.write(f.id, f.sample, '{"scale":4}', "png");
        writes.push(performance.now() - start);
        const bitmap = await createImageBitmap(
          new Blob([bytes], { type: "image/png" }),
        );
        const w = (canvas.width = bitmap.width),
          h = (canvas.height = bitmap.height);
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const rgba = new Uint8Array(ctx.getImageData(0, 0, w, h).data.buffer);
        const t = performance.now();
        const got = JSON.parse(engine.scan(rgba, w, h, false)).map(
          (r) => r.text,
        );
        times.push(performance.now() - t);
        if (!expected[f.id].every((v) => got.includes(v)))
          failures.push([f.id, got]);
      } catch (e) {
        failures.push([f.id, e.message]);
      }
    }
    const quantiles = (values) => {
      values.sort((a, b) => a - b);
      return [0.5, 0.95, 1].map(
        (q) => +values[Math.ceil(q * values.length) - 1].toFixed(2),
      );
    };
    return {
      failures,
      count: formats.length,
      writeMs: quantiles(writes),
      readMs: quantiles(times),
    };
  }, expected);
  console.log("PNG median, p95, max in ms", report);
  expect(report.count).toBe(Object.keys(expected).length);
  expect(report.failures).toEqual([]);
});

test("default SVGs, live frames and supported STL geometry", async ({
  page,
}) => {
  const report = await page.evaluate(async (expected) => {
    const engine = await import("./openbarcode.js");
    await engine.default();
    const formats = JSON.parse(engine.formats());
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const failures = [];
    let printed = 0;
    for (const f of formats) {
      try {
        const linear = f.group.startsWith("1D");
        const opts = JSON.stringify({
          scale: linear ? 6 : ["qrcode", "rgbqr"].includes(f.id) ? 16 : 8,
          margin: linear ? 10 : 4,
        });
        const verify = (kind, json) => {
          const actual = JSON.parse(json).map((r) => r.text);
          if (!expected[f.id].every((v) => actual.includes(v)))
            failures.push([f.id, kind, actual]);
        };
        const svg = engine.write(f.id, f.sample, opts, "svg");
        const img = new Image();
        img.src = URL.createObjectURL(
          new Blob([svg], { type: "image/svg+xml" }),
        );
        await img.decode();
        const w = (canvas.width = img.naturalWidth),
          h = (canvas.height = img.naturalHeight);
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(img.src);
        const rgba = new Uint8Array(ctx.getImageData(0, 0, w, h).data.buffer);
        verify("svg", engine.scan(rgba, w, h, false));
        let reads = [];
        for (let idx = 0; idx < 8 && !reads.length; idx++)
          reads = JSON.parse(engine.camera_frame(rgba, w, h, idx));
        verify("live", JSON.stringify(reads));
        if (f.relief) {
          const stl = engine.write(f.id, f.sample, opts, "stl");
          verify("stl", engine.read_stl(stl));
          printed++;
        }
      } catch (err) {
        failures.push([f.id, err.message]);
      }
    }
    return { failures, printed };
  }, expected);
  console.log("SVG and camera engine pass with binary STL checks", report);
  expect(report.failures).toEqual([]);
  expect(report.printed).toBeGreaterThanOrEqual(157);
});
