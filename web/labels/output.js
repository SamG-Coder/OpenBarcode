import {
  $,
  hint,
  modal,
  number,
  row,
  select,
  check,
  worker,
  download,
  warn,
  button,
} from "./ui.js";
import { raster } from "./render.js";
import { round } from "./model.js";
const papers = [
  ["roll", "Single label / thermal roll"],
  ["a4", "A4 · 210 × 297 mm"],
  ["letter", "US Letter · 8.5 × 11 in"],
  ["a3", "A3 · 297 × 420 mm"],
  ["a5", "A5 · 148 × 210 mm"],
  ["custom", "Custom paper"],
  ["a21", "A4 · 21 labels (63.5 × 38.1)"],
  ["a14", "A4 · 14 labels (99.06 × 38.1)"],
  ["l30", "Letter · 30 labels (2⅝ × 1 in)"],
  ["l10", "Letter · 10 labels (4 × 2 in)"],
];
const grids = {
  a21: [210, 297, 63.5, 38.1, 3, 7, 2.54],
  a14: [210, 297, 99.06, 38.1, 2, 7, 2.54],
  l30: [215.9, 279.4, 66.675, 25.4, 3, 10, 3.175],
  l10: [215.9, 279.4, 101.6, 50.8, 2, 5, 4.7625],
};
function settings(doc, paper) {
  const preset = grids[paper];
  let [pw, ph] = preset ||
    {
      roll: [doc.w, doc.h],
      letter: [215.9, 279.4],
      a3: [297, 420],
      a5: [148, 210],
    }[paper] || [210, 297];
  let x = 8,
    y = 8,
    gx = 2,
    gy = 2;
  if (preset) {
    const [, , w, h, c, r, g] = preset;
    x = round((pw - w * c - g * (c - 1)) / 2);
    y = round((ph - h * r) / 2);
    gx = g;
    gy = 0;
  }
  const n = (key, name, v, min = 0) => number("pr-" + key, name, v, min, 1500);
  return (
    (paper === "custom"
      ? row(n("pw", "Page width", pw, 5), n("ph", "Page height", ph, 5))
      : '<input type="hidden" id="pr-pw" value="' +
        pw +
        '"><input type="hidden" id="pr-ph" value="' +
        ph +
        '">') +
    (paper === "roll"
      ? ""
      : row(n("x", "Left · mm", x), n("y", "Top · mm", y)) +
        row(n("gx", "Column gap", gx), n("gy", "Row gap", gy)) +
        row(
          number("pr-cols", "Columns · 0 auto", preset?.[4] || 0, 0, 100, 1),
          number("pr-rows", "Rows · 0 auto", preset?.[5] || 0, 0, 100, 1),
        ) +
        number("pr-start", "Start at position", 1, 1, 10000, 1) +
        (!preset ? check("pr-landscape", "Landscape sheet", false) : "") +
        check("pr-marks", "Print cut lines", false))
  );
}
const num = (k) => Number($("pr-" + k)?.value || 0);
function layout(doc) {
  const { w, h } = doc,
    paper = $("paper-type").value;
  const preset = grids[paper];
  if (preset && (w !== preset[2] || h !== preset[3]))
    throw Error(
      "Set the label to " +
        preset[2] +
        " × " +
        preset[3] +
        " mm in Label setup first.",
    );
  let pw = num("pw"),
    ph = num("ph");
  if ($("pr-landscape")?.checked)
    [pw, ph] = [Math.max(pw, ph), Math.min(pw, ph)];
  const x = num("x"),
    y = num("y"),
    gx = num("gx"),
    gy = num("gy");
  const cols = num("cols") || Math.floor((pw - x + gx + 0.0001) / (w + gx));
  const rows = num("rows") || Math.floor((ph - y + gy + 0.0001) / (h + gy));
  const start = (num("start") || 1) - 1;
  if (
    cols < 1 ||
    rows < 1 ||
    x + cols * (w + gx) - gx > pw + 0.001 ||
    y + rows * (h + gy) - gy > ph + 0.001
  )
    throw Error(
      "Labels do not fit. Check paper, margins, gaps and orientation.",
    );
  if (cols * rows > 10000 || start >= cols * rows)
    throw Error("Choose a valid start position within the first sheet.");
  return {
    w,
    h,
    pw,
    ph,
    x,
    y,
    gx,
    gy,
    cols,
    rows,
    start,
    marks: !!$("pr-marks")?.checked,
  };
}
function plan(ctx) {
  const { data, index } = ctx;
  const scope = $("print-scope").value;
  const first = scope === "one" ? index : scope === "all" ? 0 : num("from") - 1;
  const last =
    scope === "one"
      ? index
      : scope === "all"
        ? data.rows.length - 1
        : num("to") - 1;
  if (first < 0 || last < first || last >= data.rows.length)
    throw Error("Choose a valid range of records.");
  const column = Number($("print-copies").value);
  const jobs = [];
  let total = 0;
  for (let i = first; i <= last; i++) {
    const raw =
      column < 0 ? String(num("copies")) : data.rows[i][column].trim();
    if (!/^\d+$/.test(raw))
      throw Error("Record " + (i + 1) + " needs a whole number of copies.");
    const copies = Number(raw);
    if (copies > 0) jobs.push({ i, copies });
    total += copies;
    if (total > 10000)
      throw Error(
        "Use a smaller range. A PDF can contain up to 10,000 labels.",
      );
  }
  if (!total) throw Error("There are no positive quantities to print.");
  return { jobs, total };
}
async function proof(ctx, l, jobs, total, revision) {
  const canvas = $("proof"),
    scale = Math.min(680 / l.pw, 700 / l.ph);
  canvas.width = l.pw * scale;
  canvas.height = l.ph * scale;
  const c = canvas.getContext("2d");
  c.scale(scale, scale);
  c.fillStyle = "#fff";
  c.fillRect(0, 0, l.pw, l.ph);
  let n = l.start;
  const capacity = l.rows * l.cols;
  for (const { i, copies } of jobs) {
    if (n >= capacity || n - l.start >= total) break;
    const label = await raster(
      ctx.doc,
      ctx.data,
      i,
      Math.max(48, Math.min(150, scale * 25.4)),
    );
    if (revision()) return;
    for (let k = 0; k < copies && n < capacity; k++, n++) {
      const x = l.x + (n % l.cols) * (l.w + l.gx),
        y = l.y + Math.floor(n / l.cols) * (l.h + l.gy);
      c.drawImage(label, x, y, l.w, l.h);
      c.strokeStyle = "#adb3c4";
      c.lineWidth = 0.8 / scale;
      c.strokeRect(x, y, l.w, l.h);
    }
  }
}
function showPdf(blob, name) {
  const url = URL.createObjectURL(blob);
  modal(
    "Print labels",
    hint(
      "Select the matching paper size and print at Actual size (100%). Turn off Fit to page. On phones, open the PDF and use the device print menu.",
    ) +
      '<div class="lab-row">' +
      button("download-again", "Save PDF", "download", "Save PDF") +
      '<a class="lab-open" target="_blank" rel="noopener" href="' +
      url +
      '">Open PDF ↗</a></div><iframe title="Print-ready PDF" id="pdf-view" src="' +
      url +
      '"></iframe>',
    "Print",
    () => {
      const view = $("pdf-view").contentWindow;
      try {
        view.focus();
        view.print();
      } catch {
        window.open(url, "_blank", "noopener");
      }
      return false;
    },
    true,
  );
  $("download-again").onclick = () => download(name, blob);
  $("lab-modal").addEventListener(
    "close",
    () => setTimeout(() => URL.revokeObjectURL(url), 60000),
    { once: true },
  );
}
export function output(ctx) {
  const { doc, data } = ctx;
  if (!doc.items.some((i) => !i.hidden))
    throw Error("Add something to the label first.");
  const count = data.rows.length;
  const paper = papers.some(([v]) => v === doc.media?.paper)
    ? doc.media.paper
    : doc.paper;
  function remember() {
    if (!$("remember-media").checked) return;
    const prefs = { paper: $("paper-type").value, dpi: num("dpi") };
    for (const k of ["x", "y", "gx", "gy", "cols", "rows", "pw", "ph"])
      if ($("pr-" + k)) prefs[k] = num(k);
    for (const k of ["landscape", "marks"]) prefs[k] = !!$("pr-" + k)?.checked;
    if (JSON.stringify(doc.media) !== JSON.stringify(prefs))
      ctx.change(() => (doc.media = prefs));
  }
  let generation = 0,
    timer,
    running = false,
    active;
  const html =
    '<div class="print-panel"><div id="print-inputs">' +
    select("paper-type", "Paper", papers, paper) +
    '<div id="page-settings">' +
    settings(doc, paper) +
    "</div>" +
    select(
      "print-scope",
      "Records",
      [
        ["all", "All " + count + " records"],
        ["one", "Current record (" + (ctx.index + 1) + ")"],
        ["range", "Choose a range"],
      ],
      data.source === "Sample products" ? "one" : "all",
    ) +
    '<div id="print-range" hidden>' +
    row(
      number("pr-from", "From", 1, 1, count, 1),
      number("pr-to", "To", count, 1, count, 1),
    ) +
    "</div>" +
    select(
      "print-copies",
      "Copies per record",
      [[-1, "Fixed number"], ...data.headers.map((h, i) => [i, "Use " + h])],
      -1,
    ) +
    row(
      number("pr-copies", "Copies", 1, 1, 10000, 1),
      select(
        "pr-dpi",
        "Resolution",
        [
          [203, "203 dpi"],
          [300, "300 dpi"],
          [600, "600 dpi"],
        ],
        doc.media?.dpi || 300,
      ),
    ) +
    check("remember-media", "Remember paper and resolution in design", true) +
    '</div><div class="print-right"><div id="proof-area"><canvas id="proof"></canvas></div><div id="print-total"></div>' +
    hint(
      "First page preview. Grey outlines are guides unless cut lines are enabled.",
    ) +
    '<progress id="print-progress" hidden></progress>' +
    select(
      "print-mode",
      "Output",
      [
        ["pdf", "Download PDF"],
        ["print", "Open print preview"],
        ["png", "PNG · current label only"],
      ],
      "pdf",
    ) +
    "</div></div>";
  modal(
    "Print & export",
    html,
    "Download PDF",
    async () => {
      generation++;
      clearTimeout(timer);
      const kind = $("print-mode").value;
      const dpi = num("dpi");
      const name = doc.name || "Labels";
      if (kind === "png") {
        const canvas = await raster(doc, data, ctx.index, dpi);
        const blob = await new Promise((r) => canvas.toBlob(r));
        if (!blob) throw Error("Cannot export PNG at this resolution.");
        download(name + ".png", blob);
        return;
      }
      const l = layout(doc),
        { jobs } = plan(ctx);
      const client = (active = worker()),
        progress = $("print-progress");
      const token = generation;
      running = true;
      progress.max = jobs.length;
      progress.value = 0;
      progress.hidden = false;
      const controls = [...$("modal-body").querySelectorAll("input,select")];
      controls.forEach((e) => (e.disabled = true));
      try {
        for (const { i, copies } of jobs) {
          const canvas = await raster(doc, data, i, dpi);
          if (token !== generation) return false;
          const w = canvas.width,
            h = canvas.height;
          const pixels = canvas.getContext("2d").getImageData(0, 0, w, h)
            .data.buffer;
          canvas.width = 1;
          await client.run({ op: "add", pixels, w, h, copies }, [pixels]);
          progress.value++;
        }
        const bytes = await client.run({ op: "finish", layout: l });
        const blob = new Blob([bytes], { type: "application/pdf" });
        remember();
        if (kind === "print") {
          showPdf(blob, name + ".pdf");
          return false;
        }
        download(name + ".pdf", blob);
      } catch (e) {
        if (token === generation) throw e;
        return false;
      } finally {
        client.end();
        running = false;
        progress.hidden = true;
        controls.forEach((e) => (e.disabled = false));
      }
    },
    true,
  );
  if (doc.media?.paper === paper) {
    for (const key of ["x", "y", "gx", "gy", "cols", "rows", "pw", "ph"]) {
      if ($("pr-" + key) && Number.isFinite(doc.media[key]))
        $("pr-" + key).value = doc.media[key];
    }
    for (const key of ["landscape", "marks"])
      if ($("pr-" + key)) $("pr-" + key).checked = !!doc.media[key];
  }
  function update() {
    if (running) return;
    const rev = ++generation;
    clearTimeout(timer);
    warn("");
    const png = $("print-mode").value === "png";
    $("lab-confirm").textContent = png
      ? "Download PNG"
      : $("print-mode").value === "print"
        ? "Create print preview"
        : "Download PDF";
    $("print-range").hidden = $("print-scope").value !== "range";
    $("pr-copies").closest("label").hidden = $("print-copies").value !== "-1";
    for (const el of $("print-inputs").querySelectorAll("input,select")) {
      el.disabled = !!el.closest("[hidden]") || (png && el.id !== "pr-dpi");
    }
    try {
      const l = png
        ? {
            pw: doc.w,
            ph: doc.h,
            w: doc.w,
            h: doc.h,
            x: 0,
            y: 0,
            gx: 0,
            gy: 0,
            start: 0,
            cols: 1,
            rows: 1,
          }
        : layout(doc);
      const { jobs, total } = png
        ? { jobs: [{ i: ctx.index, copies: 1 }], total: 1 }
        : plan(ctx);
      const pages = Math.ceil((total + l.start) / (l.cols * l.rows));
      $("print-total").textContent =
        total.toLocaleString() +
        " label" +
        (total === 1 ? "" : "s") +
        " · " +
        pages +
        " page" +
        (pages === 1 ? "" : "s") +
        " · " +
        l.cols +
        " × " +
        l.rows;
      timer = setTimeout(
        () =>
          proof(ctx, l, jobs, total, () => rev !== generation).catch((e) => {
            if (rev === generation) warn(e);
          }),
        120,
      );
    } catch (e) {
      $("proof").width = 1;
      $("print-total").textContent = "Check settings";
      warn(e);
    }
  }
  $("paper-type").onchange = () => {
    $("page-settings").innerHTML = settings(doc, $("paper-type").value);
    update();
  };
  $("modal-body").querySelector(".print-panel").oninput = update;
  $("lab-modal").addEventListener(
    "close",
    () => {
      generation++;
      clearTimeout(timer);
      active?.end();
    },
    { once: true },
  );
  update();
}
