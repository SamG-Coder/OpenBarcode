import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";

async function scan(page, ...values) {
  for (const value of values) {
    await page.fill("#scan-input", value);
    await page.press("#scan-input", "Enter");
  }
}
async function exportFile(page, kind, view) {
  await page.click("#export");
  await page.selectOption("#file-kind", kind);
  if (view) await page.selectOption("#export-view", view);
  const wait = page.waitForEvent("download", { timeout: 10000 });
  await page.click("#confirm");
  const download = await wait;
  expect(download.suggestedFilename()).toMatch(new RegExp("\\." + kind + "$"));
  const bytes = readFileSync(await download.path());
  await expect(page.locator("#popup")).toBeHidden();
  return bytes;
}
async function open(page) {
  await page.goto("./stocktake/");
  await expect(page.locator("#save-state")).toHaveText("Saved on device");
}
test.beforeEach(async ({ page }) => {
  page.on("pageerror", (e) => console.log("page exception", e.message));
  await open(page);
});

test("saved group layout, held values, Excel, safe text files and backup restore", async ({
  page,
}) => {
  await page.click("#layouts");
  await page.click("#make-layout");
  await page.fill("#layout-name", "Shelf count");
  await page.fill("#col-0", "Shelf");
  await page.check("#field-list .check input");
  await page.click("#add-field");
  await page.fill("#col-1", "Item ID");
  await page.check("#scan-qty");
  await page.click("#confirm");
  await expect(page.locator("#layout option:checked")).toHaveText(
    "Shelf count",
  );
  const id = "000013456789123456789";
  await scan(page, "B,004", id, "3", id, "4", "=1+2", "1");
  await expect(page.locator("#units")).toHaveText("8");
  await expect(page.locator("#groups")).toHaveText("2");
  await page.reload();
  await expect(page.locator("#layout option:checked")).toHaveText(
    "Shelf count",
  );
  await expect(page.locator("#records")).toHaveText("3");
  await expect(page.locator("#ledger tbody tr")).toHaveCount(2);
  const xlsx = await exportFile(page, "xlsx");
  writeFileSync("test-results/inventory.xlsx", xlsx);
  const files = unzipSync(xlsx);
  const xml = (name) => strFromU8(files["xl/" + name + ".xml"]);
  expect(xml("workbook")).toContain('name="Counts"');
  expect(xml("workbook")).toContain('name="Scan log"');
  expect(xml("workbook")).toContain('name="Summary"');
  expect(xml("sharedStrings")).toContain(id);
  expect(xml("sharedStrings")).toContain("=1+2");
  expect(xml("worksheets/sheet1")).not.toContain("<f>");
  expect(xml("worksheets/sheet1")).toContain("<v>7</v>");
  expect(xml("worksheets/sheet1")).toContain("autoFilter");
  const csv = (await exportFile(page, "csv", "counts")).toString("utf8");
  expect(csv).toContain('"B,004","' + id + '","7","2"');
  expect(csv).toContain('"\'=1+2"');
  const tsv = (await exportFile(page, "tsv", "log")).toString("utf8");
  expect(tsv).toContain('"B,004"\t"' + id + '"\t"3"');
  const json = await exportFile(page, "json");
  const saved = JSON.parse(json);
  expect(saved.entries).toHaveLength(3);
  expect(Object.keys(saved.entries[0]).sort()).toEqual([
    "at",
    "operator",
    "quantity",
    "source",
    "values",
  ]);
  expect(json.toString()).toEqual(JSON.stringify(saved));
  await page.click("#new-session");
  await page.fill("#new-name", "Storage 2");
  await page.click("#confirm");
  await expect(page.locator("#units")).toHaveText("0");
  await page.click("#sessions");
  await page.click("#restore");
  await page.setInputFiles("#import-file", {
    name: "backup.json",
    mimeType: "application/json",
    buffer: json,
  });
  await page.click("#confirm");
  await expect(page.locator("#units")).toHaveText("8");
  await page.click("#sessions");
  await expect(page.locator(".pick")).toHaveCount(3);
});

test("reconciliation keeps missing products, corrections, undo, locking and search", async ({
  page,
}) => {
  await scan(page, "001", "002", "002");
  await expect(page.locator("#units")).toHaveText("3");
  await page.click("#import");
  await page.setInputFiles("#import-file", {
    name: "plan.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Expected,Barcode\r\n1,001\r\n4,002\r\n1,003"),
  });
  await page.click("#confirm");
  await expect(page.locator("#popup-title")).toContainText("expected stock");
  await page.click("#confirm");
  await expect(page.locator("#comparison")).toContainText(
    "2 groups with differences",
  );
  await page.click("#diff");
  await expect(page.locator("#ledger tbody tr")).toHaveCount(2);
  await page.fill("#filter", "003");
  const row = page.locator("#ledger tbody tr");
  await expect(row).toContainText("-1");
  await row.locator("button").click();
  await page.click("#confirm");
  await page.click("#confirm");
  await expect(page.locator("#units")).toHaveText("4");
  await page.fill("#filter", "");
  await page.click('[data-tab="log"]');
  await page.click("#undo");
  await page.click("#confirm");
  await expect(page.locator("#units")).toHaveText("3");
  await row.first().locator("button").click();
  await page.fill("#edit-qty", "3");
  await page.click("#confirm");
  await expect(page.locator("#units")).toHaveText("5");
  await page.click('[data-tab="counts"]');
  await expect(page.locator("#comparison")).toContainText(
    "1 groups with differences",
  );
  await page.click("#finish");
  await page.click("#confirm");
  await expect(page.locator("#scan-form")).toBeHidden();
  await page.reload();
  await expect(page.locator("#closed")).toBeVisible();
  await page.click("#finish");
  await page.click("#confirm");
  await expect(page.locator("#scan-form")).toBeVisible();
});
test("mobile layout, portable template and local storage conflict handling", async ({
  page,
  context,
}) => {
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 845 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.click("#layouts");
  const download = page.waitForEvent("download");
  await page.locator('[data-action="download"]').nth(1).click();
  const bytes = readFileSync(await (await download).path());
  await page.setInputFiles("#layout-file", {
    name: "stock.json",
    mimeType: "application/json",
    buffer: bytes,
  });
  await page.fill("#layout-name", "Main location");
  await page.click("#confirm");
  await expect(page.locator("#scan-label")).toHaveText("Location");
  const tab = await context.newPage();
  await open(tab);
  await scan(page, "Store", "10001");
  await expect(page.locator("#units")).toHaveText("1");
  await scan(tab, "Store", "10002");
  await expect(tab.locator("#stock-error")).toContainText("Another tab");
  await tab.reload();
  await expect(tab.locator("#ledger")).toContainText("10001");
  await tab.close();
});
test("camera scans once per presentation and stops on exit", async ({
  page,
}) => {
  await page.evaluate(async () => {
    const e = await import("./openbarcode.js");
    await e.default();
    const png = e.write("qrcode", "STOCK-234", "{}", "png");
    const bitmap = await createImageBitmap(
      new Blob([png], { type: "image/png" }),
    );
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext("2d");
    const draw = () => {
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 640, 480);
      ctx.drawImage(bitmap, 145, 65, 350, 350);
    };
    draw();
    setInterval(draw, 80);
    window.stream = canvas.captureStream(12);
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => window.stream,
    });
  });
  await page.click("#start-camera");
  await expect(page.locator("#ledger")).toContainText("STOCK-234");
  await page.waitForTimeout(1100);
  await expect(page.locator("#units")).toHaveText("1");
  await page.click("#stop-camera");
  expect(
    await page.evaluate(() => window.stream.getVideoTracks()[0].readyState),
  ).toBe("ended");
});

test("serial conflict, session context, change history and backup validation", async ({
  page,
}) => {
  await page.click("#new-session");
  await page.fill("#new-name", "Cycle 4");
  await page.selectOption("#new-layout", "serial");
  await page.fill("#count-site", "Site 07");
  await page.fill("#count-operator", "Team A");
  await page.fill("#count-reference", "R-89");
  await page.click("#confirm");
  await expect(page.locator("#session-info")).toContainText("Team A");
  await scan(page, "B-172", "SN-02", "SN-02");
  await expect(page.locator("#stock-error")).toContainText("already counted");
  await expect(page.locator("#records")).toHaveText("1");
  await scan(page, "SN-03");
  await expect(page.locator("#records")).toHaveText("2");
  await page.reload();
  await expect(page.locator("#records")).toHaveText("2");
  await scan(page, "C-999", "SN-03");
  await expect(page.locator("#stock-error")).toContainText("already counted");
  await page.click("#undo");
  await page.click("#confirm");
  await expect(page.locator("#records")).toHaveText("1");
  const csv = (await exportFile(page, "csv", "changes")).toString("utf8");
  expect(csv).toContain("Removed");
  expect(csv).toContain("SN-03");
  expect(csv).toContain("Team A");
  const log = (await exportFile(page, "csv", "log")).toString("utf8");
  for (const text of ["SN-02", "Site 07", "R-89", "Team A"])
    expect(log).toContain(text);
  const backup = JSON.parse(await exportFile(page, "json"));
  expect(backup.session.changes).toHaveLength(1);
  backup.entries.push(backup.entries[0]);
  await page.click("#sessions");
  await page.click("#restore");
  await page.setInputFiles("#import-file", {
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await page.click("#confirm");
  await expect(page.locator("#popup-error")).toContainText("duplicate serials");
  await page.click("#cancel");
  await expect(page.locator("#records")).toHaveText("1");
});
test("rapid input remains ordered, paginates and never becomes markup", async ({
  page,
}) => {
  await page.evaluate(() => {
    const input = document.querySelector("#scan-input");
    for (let n = 0; n < 70; n++) {
      input.value = "001" + n;
      input.form.requestSubmit();
    }
  });
  await expect(page.locator("#records")).toHaveText("70", { timeout: 15000 });
  await expect(page.locator("#ledger tbody tr")).toHaveCount(40);
  await page.click("#next");
  await expect(page.locator("#ledger tbody tr")).toHaveCount(30);
  await expect(page.locator("#ledger tbody tr").last()).toContainText("0010");
  await scan(page, "<b>SKU</b>");
  await expect(page.locator("#ledger tbody tr").first()).toContainText(
    "<b>SKU</b>",
  );
  await expect(page.locator("#ledger b")).toHaveCount(0);
});
test("large restores keep identifiers and export all pages even under a filter", async ({
  page,
}) => {
  await scan(page, "0000000000000");
  const data = JSON.parse(await exportFile(page, "json"));
  const seed = data.entries[0];
  data.entries = Array.from({ length: 20_000 }, (_, i) => ({
    ...seed,
    values: [String(i % 10_000).padStart(13, "0")],
  }));
  await page.click("#sessions");
  await page.click("#restore");
  await page.setInputFiles("#import-file", {
    name: "warehouse.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  const start = performance.now();
  await page.click("#confirm");
  await expect(page.locator("#units")).toHaveText(/20\D?000/, {
    timeout: 30_000,
  });
  const restored = performance.now();
  await expect(page.locator("#groups")).toHaveText(/10\D?000/);
  await page.fill("#filter", "0000000009999");
  await expect(page.locator("#ledger tbody tr")).toHaveCount(1);
  const beforeExport = performance.now();
  const excel = await exportFile(page, "xlsx");
  console.log("20,000 scans", {
    restoreMs: Math.round(restored - start),
    excelMs: Math.round(performance.now() - beforeExport),
  });
  const files = unzipSync(excel);
  for (const [name, rows] of [
    ["sheet1", 10_001],
    ["sheet2", 20_001],
  ]) {
    const xml = strFromU8(files["xl/worksheets/" + name + ".xml"]);
    expect(xml.match(/<row /g)?.length).toBe(rows);
  }
  await page.reload();
  await expect(page.locator("#records")).toHaveText(/20\D?000/, {
    timeout: 30_000,
  });
});
