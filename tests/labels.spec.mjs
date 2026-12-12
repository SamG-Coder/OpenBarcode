import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
async function save(page, button, ext) {
  const event = page.waitForEvent("download", { timeout: 15000 });
  await page.click(button);
  const file = await event;
  expect(file.suggestedFilename().endsWith(ext)).toBeTruthy();
  return readFileSync(await file.path());
}
async function open(page) {
  await page.goto("./labels/");
  await expect(page.locator("#studio")).not.toHaveAttribute("inert", "");
  await expect(page.locator("#field-0")).toHaveText("Product");
}
async function confirm(page) {
  await page.click("#lab-confirm");
  await expect(page.locator("#lab-modal")).toBeHidden();
}
async function pdf(page, path) {
  const bytes = await save(page, "#lab-confirm", ".pdf");
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  writeFileSync("test-results/" + path + ".pdf", bytes);
  return bytes.toString("latin1");
}
test.beforeEach(({ page }) => {
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => console.error(e.message));
});

test("merge CSV fields, verify partial A4 sheets, roll size, copy counts and PNG", async ({
  page,
}) => {
  await open(page);
  await page.click("#load-data");
  await page.setInputFiles("#data-file", {
    name: "products.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      'Product,Barcode,Quantity,Category,Location\r\n"Widget, blue",00001234,2,Tools,A1\r\nBrass,00005123,1,Parts,A2\r\nDark,00004242,0,Spare,A3',
    ),
  });
  await expect(page.locator("#preview-box")).toContainText("Widget, blue");
  await confirm(page);
  await page.click("#output-label");
  await page.selectOption("#print-copies", "2");
  await expect(page.locator("#print-total")).toContainText(
    "3 labels · 3 pages",
  );
  const roll = await pdf(page, "labels-roll");
  expect(roll).toContain("/Count 3");
  expect(roll.match(/\/Subtype \/Image/g)).toHaveLength(2);
  await page.selectOption("#preset-size", {
    label: "A4 · 21 per sheet · 63.5 × 38.1 mm",
  });
  await page.click("#output-label");
  await expect(page.locator("#print-total")).toContainText("3 × 7");
  await page.fill("#pr-start", "21");
  await expect(page.locator("#print-total")).toContainText("2 pages");
  const a4 = await pdf(page, "labels-a4");
  expect(a4).toContain("/Count 2");
  await page.click("#output-label");
  await page.selectOption("#print-mode", "png");
  const png = await save(page, "#lab-confirm", ".png");
  expect(png.readUInt32BE(16)).toBe(750);
  expect(png.readUInt32BE(20)).toBe(450);
});
test("stocktake to grouped labels, individual scans and Excel worksheet fields", async ({
  page,
}) => {
  await page.goto("./stocktake/");
  await expect(page.locator("#save-state")).toHaveText("Saved on device");
  for (const v of ["000003", "000003", "000004"]) {
    await page.fill("#scan-input", v);
    await page.press("#scan-input", "Enter");
  }
  await expect(page.locator("#units")).toHaveText("3");
  await page.click("#export");
  const xlsx = await save(page, "#confirm", ".xlsx");
  await page.click("#print-labels");
  await expect(page.locator("#preview-box")).toContainText("2 records");
  await page.selectOption("#grouping", "log");
  await expect(page.locator("#preview-box")).toContainText("3 records");
  await page.selectOption("#grouping", "counts");
  await expect(page.locator("#preview-box")).toContainText("2 records");
  await confirm(page);
  await page.click("#output-label");
  await page.selectOption("#print-copies", "1");
  await expect(page.locator("#print-total")).toContainText("3 labels");
  await pdf(page, "stock-labels");
  await page.click("#load-data");
  await page.setInputFiles("#data-file", {
    name: "warehouse.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: xlsx,
  });
  await expect(page.locator("#preview-box")).toContainText("000003");
  await expect(page.locator("#sheet option")).toHaveCount(4);
  await page.selectOption("#sheet", "1");
  await expect(page.locator("#preview-box")).toContainText("3 records");
  await expect(page.locator("#preview-box")).toContainText("Scanned at");
  await confirm(page);
  await expect(page.locator("#field-0")).toHaveText("Barcode");
  await page.click("#table-view");
  await page.fill('[data-r="0"][data-c="0"]', "NEW");
  await confirm(page);
  await page.click('[data-route="stocktake"]');
  await expect(page.locator("#ledger")).toContainText("000003");
  await expect(page.locator("#ledger")).not.toContainText("NEW");
});
test("drag, resize, duplicate, layer visibility, undo, redo and local templates", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await open(page);
  const box = await page.locator("#paper").boundingBox();
  const x = box.x + box.width * 0.45,
    y = box.y + box.height * 0.3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 18, y + 32, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator("#prop-text")).toHaveValue("{{Product}}");
  const after = Number(await page.inputValue("#prop-y"));
  expect(after).toBeGreaterThan(11);
  const grip = await page.locator(".grip.se").boundingBox();
  await page.mouse.move(grip.x + 5, grip.y + 5);
  await page.mouse.down();
  await page.mouse.move(grip.x - 40, grip.y + 15, { steps: 4 });
  await page.mouse.up();
  expect(Number(await page.inputValue("#prop-w"))).toBeLessThan(67);
  await page.click("#duplicate");
  await page.click('[data-tab="layers"]');
  await expect(page.locator(".layer")).toHaveCount(9);
  await page.click("#lab-undo");
  await expect(page.locator(".layer")).toHaveCount(8);
  await page.keyboard.press("Control+Shift+z");
  await expect(page.locator(".layer")).toHaveCount(9);
  await page.click(".layer:first-child button:last-child");
  await expect(
    page.locator(".layer:first-child button:last-child"),
  ).toHaveAttribute("aria-label", "Show");
  await page.click("#save-label");
  await page.fill("#save-name", "Warehouse label");
  await confirm(page);
  await page.click("#designs");
  await page.click("#start-blank");
  await expect(page.locator("#doc-name")).toContainText("Untitled");
  await page.click("#designs");
  await page.click("#open-saved-0");
  await expect(page.locator("#doc-name")).toContainText("Warehouse label");
  await expect(page.locator("#save-status")).toHaveText("Saved on device");
  await page.reload();
  await expect(page.locator("#doc-name")).toContainText("Warehouse label");
});
test("manual labels, custom fields, two records, portrait, JSON export and restore", async ({
  page,
}) => {
  await open(page);
  await page.click("#designs");
  await page.click("#start-blank");
  await page.click("#portrait");
  await expect(page.locator("#label-w")).toHaveValue("50");
  await page.click("#add-column");
  await page.fill("#field-name", "Asset tag");
  await page.fill("#field-value", "0001182");
  await confirm(page);
  await expect(page.locator("#prop-text")).toHaveValue("{{Asset tag}}");
  await page.click("#insert-qr");
  await expect(page.locator("#prop-format")).toHaveValue("qrcode");
  await page.selectOption("#prop-format", "datamatrix");
  await expect(page.locator("#prop-format option")).toHaveCount(160);
  await page.click("#edit-fields");
  await page.click("#new-row");
  await page.fill('[data-r="1"][data-c="0"]', "0001183");
  await confirm(page);
  await expect(page.locator("#data-count")).toContainText("2 records");
  await page.click("#save-label");
  await page.selectOption("#save-kind", "file");
  await page.check("#save-data");
  const project = await save(page, "#lab-confirm", ".json");
  expect(JSON.parse(project).data.rows[1][0]).toBe("0001183");
  await page.click("#designs");
  await page.click("#start-inventory");
  await page.click("#designs");
  await page.setInputFiles("#design-file", {
    name: "tag.label.json",
    mimeType: "application/json",
    buffer: project,
  });
  await expect(page.locator("#lab-modal")).toBeHidden();
  await expect(page.locator("#size-caption")).toHaveText("50 × 75 mm");
  await page.click("#output-label");
  await page.selectOption("#print-mode", "print");
  await page.click("#lab-confirm");
  await expect(page.locator("#pdf-view")).toHaveAttribute("src", /^blob:/);
  await page.click("#lab-close");
});
test("small touch layout, image, non-fitting sheet and invalid field checks", async ({
  browser,
  baseURL,
}) => {
  const p = await browser.newPage({
    viewport: { width: 360, height: 810 },
    isMobile: true,
    hasTouch: true,
  });
  await p.goto(new URL("labels/", baseURL).href);
  for (const width of [320, 390, 760, 820, 970, 1300]) {
    await p.setViewportSize({ width, height: 850 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.tap("#insert-text");
  await p.fill("#prop-text", "{{missing}}");
  await p.press("#prop-text", "Tab");
  await expect(p.locator("#label-note")).toContainText("Missing field");
  await p.tap("#output-label");
  await p.click("#lab-confirm");
  await expect(p.locator("#modal-error")).toContainText("Missing field");
  await p.click("#lab-close");
  await p.tap("#lab-undo");
  await expect(p.locator("#label-note")).toBeHidden();
  await p.tap('[data-tab="insert"]');
  await p.setInputFiles("#photo", "web/preview.png");
  await expect(p.locator("#replace-img")).toBeVisible();
  await p.tap("#output-label");
  await p.selectOption("#paper-type", "a4");
  await p.fill("#pr-cols", "6");
  await p.click("#lab-confirm");
  await expect(p.locator("#modal-error")).toContainText("do not fit");
  await p.close();
});
test("match renamed fields, keep paper settings and paginate a Letter run", async ({
  page,
}) => {
  await open(page);
  await page.click("#load-data");
  await page.setInputFiles("#data-file", {
    name: "warehouse.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Item;SKU;Bin;Product type;Quantity\nLamp;000712;B22;Lighting;31",
    ),
  });
  await expect(page.locator("#preview-box")).toContainText("Lamp");
  await page.selectOption("#merge-mode", "keep");
  for (const [field, column] of [
    ["Category", "3"],
    ["Location", "2"],
    ["Product", "0"],
    ["Barcode", "1"],
  ]) {
    await page
      .locator("#map-list label")
      .filter({ hasText: new RegExp("^" + field) })
      .locator("select")
      .selectOption(column);
  }
  await confirm(page);
  await page.selectOption("#preset-size", {
    label: "Letter · 30 per sheet · 66.675 × 25.4 mm",
  });
  await page.click("#output-label");
  await page.selectOption("#pr-dpi", "203");
  await page.selectOption("#print-copies", "4");
  await expect(page.locator("#print-total")).toHaveText(
    "31 labels · 2 pages · 3 × 10",
  );
  const doc = await pdf(page, "labels-letter");
  expect(doc.match(/\/Subtype \/Image/g)).toHaveLength(1);
  await page.click("#output-label");
  await expect(page.locator("#pr-dpi")).toHaveValue("203");
  await expect(page.locator("#print-copies")).toHaveValue("-1");
  await page.click("#lab-close");
  await page.click("#save-label");
  await page.selectOption("#save-kind", "file");
  const saved = JSON.parse(await save(page, "#lab-confirm", "json"));
  expect(saved.data).toBeUndefined();
  expect(saved.doc.items.find((i) => i.kind === "barcode").text).toBe(
    "{{SKU}}",
  );
});
test("manual entry, keyboard actions, invalid quantities and QR asset labels", async ({
  page,
}) => {
  await open(page);
  await page.click("#load-data");
  await page.click("#source-manual");
  await page.fill("#manual", "Asset, Barcode, Quantity");
  await confirm(page);
  await page.click("#table-view");
  for (const [i, v] of ["Monitor", "012004", "1.5"].entries())
    await page.fill('[data-r="0"][data-c="' + i + '"]', v);
  await confirm(page);
  await page.click("#designs");
  await page.click("#start-qr");
  await page.click("#output-label");
  await page.selectOption("#print-copies", "2");
  await page.click("#lab-confirm");
  await expect(page.locator("#modal-error")).toContainText("whole number");
  await page.click("#lab-close");
  await page.click("#output-label");
  await pdf(page, "labels-qr");
  await page.click("#insert-line");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Control+d");
  await page.click('[data-tab="layers"]');
  await expect(page.locator(".layer")).toHaveCount(7);
  await page.click("#lab-undo");
  await page.click("#lab-undo");
  await page.click("#lab-undo");
  await expect(page.locator(".layer")).toHaveCount(5);
});
