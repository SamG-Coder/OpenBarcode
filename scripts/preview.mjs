import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "msedge" : undefined,
});
try {
  for (const [width, height] of [
    [1440, 980],
    [390, 844],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: width < 500,
    });
    page.on("pageerror", (error) => console.log(error));
    page.on("console", (msg) => {
      if (msg.type() === "error") console.log(msg.text());
    });
    await page.goto(process.argv[2] || "http://127.0.0.1:4141/OpenBarcode/");
    await page
      .locator("#frame")
      .waitFor({ state: "visible", timeout: 4000 })
      .catch(() => null);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: "test-results/" + width + ".png",
      fullPage: true,
    });
    console.log(width, (await page.locator("main").innerText()).slice(0, 500));
  }
} finally {
  await browser.close();
}
