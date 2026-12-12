import { test, expect } from "@playwright/test";
import { pages, origin, pathFor } from "../web/pages.js";

test("sitemap, crawlable tool pages, social metadata and catalog without scripts", async ({
  browser,
  baseURL,
  request,
}) => {
  const sitemap = await request.get(new URL("sitemap.xml", baseURL).href);
  expect(sitemap.ok()).toBeTruthy();
  expect(sitemap.headers()["content-type"]).toContain("xml");
  const urls = Array.from(
    (await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g),
    (m) => m[1],
  );
  expect(urls.sort()).toEqual(
    Object.keys(pages)
      .map((k) => origin + pathFor(k))
      .sort(),
  );
  const preview = await request.get(new URL("preview.png", baseURL).href);
  expect(preview.ok()).toBeTruthy();
  expect((await preview.body()).readUInt32BE(16)).toBe(1200);
  const page = await browser.newPage({ javaScriptEnabled: false });
  const titles = new Set(),
    descriptions = new Set();
  for (const [key, p] of Object.entries(pages)) {
    const target = new URL(pathFor(key), baseURL).href;
    const res = await page.goto(target);
    expect(res.status(), target).toBe(200);
    await expect(page.locator("h1")).toHaveText(p.heading);
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator("link[rel=canonical]")).toHaveAttribute(
      "href",
      origin + pathFor(key),
    );
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
      "content",
      origin + pathFor(key),
    );
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      "content",
      "summary_large_image",
    );
    await expect(page.locator("nav a[aria-current]")).toHaveCount(1);
    const schema = JSON.parse(
      await page.locator('script[type="application/ld+json"]').textContent(),
    );
    expect(schema["@graph"][1].url).toBe(origin + pathFor(key));
    expect(await page.locator("#guide a").count()).toBe(
      Object.keys(pages).length - 1,
    );
    titles.add(await page.title());
    descriptions.add(
      await page.locator("meta[name=description]").getAttribute("content"),
    );
    if (key === "formats")
      await expect(page.locator("#library a")).toHaveCount(160);
  }
  expect(titles.size).toBe(urls.length);
  expect(descriptions.size).toBe(urls.length);
  await page.close();
});

test("deep links select the right generator and preserve legacy routes", async ({
  page,
}) => {
  for (const [key, p] of Object.entries(pages).filter(([, p]) => p.id)) {
    await page.goto("./" + pathFor(key));
    await expect(page.locator("#download")).toBeEnabled({ timeout: 20000 });
    await expect(page.locator("h1")).toHaveText(p.heading);
    await expect(page.locator("#output")).toHaveValue(p.output || "PNG");
    if (p.id === "rgbqr")
      await expect(page.locator("#data")).toHaveValue(
        "Layer one\nLayer two\nLayer three",
      );
    else
      await expect(
        page.locator('.preset[aria-pressed="true"]'),
      ).toHaveAttribute("data-id", p.id);
  }
  await page.goto("./#scan");
  await expect(page.locator("#scan")).toBeVisible();
  await page.click('[data-route="formats"]');
  await expect(page.locator("#formats")).toBeVisible();
  await expect(page.locator("#library a")).toHaveCount(160);
  await page.goBack();
  await expect(page.locator("#scan")).toBeVisible();
  await page.click('[data-route="stocktake"]');
  await expect(page.locator("#save-state")).toHaveText("Saved on device");
  await page.click('[data-route="generate"]');
  await expect(page.locator("#download")).toBeEnabled();
});
