import {
  $,
  button,
  esc,
  hint,
  icon,
  modal,
  paintIcons,
  pressed,
  safe,
  warn,
} from "./ui.js";
import {
  clamp,
  round,
  samples,
  starter,
  token,
  fieldFor,
  fit,
  item,
  id,
  code,
  text,
} from "./model.js";
import { resume, persist, library, saveAs } from "./library.js";
import { editRows, editField, importData } from "./data.js";
import { surface } from "./surface.js";
import { inspect, initFormats } from "./inspector.js";
import { output } from "./output.js";

const history = [],
  future = [];
const MAX_HISTORY = 80;
let clipboard = [],
  tab = "insert",
  replacement,
  saveTimer;
const ctx = {
  doc: starter("inventory", samples),
  data: samples,
  index: 0,
  selected: new Set(),
  grid: false,
  snap: true,
  step: 1,
  unit: "mm",
  multi: false,
  chosen: () => ctx.doc.items.filter((i) => ctx.selected.has(i.id)),
  display: (n) => round(n / (ctx.unit === "in" ? 25.4 : 1)),
  snapshot: () => ({
    doc: structuredClone(ctx.doc),
    data: ctx.data,
    index: ctx.index,
  }),
  change(fn) {
    const before = ctx.snapshot();
    fn();
    ctx.commit(before);
  },
  commit(before, refresh = true) {
    history.push(before);
    future.length = 0;
    if (history.length > MAX_HISTORY) history.shift();
    if (refresh) panels();
    else {
      historyButtons();
      surfaceView.refresh();
    }
    scheduleSave();
  },
  apply(doc, data, index, place) {
    ctx.change(() => {
      Object.assign(ctx, { doc, data, index });
      ctx.selected.clear();
      if (!data.headers.length) tab = "insert";
      if (place) put("field", place);
    });
  },
  select(ids, toggle = false) {
    if (!toggle) ctx.selected.clear();
    for (const key of ids)
      if (toggle && ctx.selected.has(key)) ctx.selected.delete(key);
      else ctx.selected.add(key);
    if (tab !== "layers" && !ctx.multi)
      tab = ctx.selected.size ? "settings" : "insert";
    panels(false);
  },
  render: () => surfaceView.refresh(),
  panels: () => panels(false),
  insert: (kind, field, p) => ctx.change(() => put(kind, field, p)),
  photo: safe(async (file) => {
    if (!file) return;
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 12 * 1024 * 1024
    )
      throw Error("Choose a PNG, JPEG or WebP up to 12 MiB.");
    const source = await createImageBitmap(file);
    const canvas = document.createElement("canvas"),
      k = Math.min(1, 2048 / Math.max(source.width, source.height));
    canvas.width = Math.max(1, Math.round(source.width * k));
    canvas.height = Math.max(1, Math.round(source.height * k));
    canvas
      .getContext("2d")
      .drawImage(source, 0, 0, canvas.width, canvas.height);
    source.close();
    const src = canvas.toDataURL();
    const found = ctx.doc.items.find((i) => i.id === replacement);
    replacement = null;
    ctx.change(() => {
      if (found) found.src = src;
      else put("image", src);
    });
  }),
  replaceImage(key) {
    replacement = key;
    $("photo").click();
  },
  order(delta) {
    ctx.change(() => {
      const a = ctx.doc.items;
      for (let j = 0; j < a.length; j++) {
        const n = delta > 0 ? a.length - 1 - j : j;
        if (
          ctx.selected.has(a[n].id) &&
          a[n + delta] &&
          !ctx.selected.has(a[n + delta].id)
        )
          [a[n], a[n + delta]] = [a[n + delta], a[n]];
      }
    });
  },
  help() {
    modal(
      "Keyboard shortcuts",
      [
        ["Undo / redo", "Ctrl Z / Ctrl Shift Z"],
        ["Save a design", "Ctrl S"],
        ["Print or download", "Ctrl P"],
        ["Duplicate", "Ctrl D"],
        ["Copy / paste", "Ctrl C / V"],
        ["Select all", "Ctrl A"],
        ["Select several objects", "Shift + click"],
        ["Nudge 0.1 mm", "Arrow keys"],
        ["Nudge 1 mm", "Shift + arrow"],
        ["Bypass snapping", "Alt + drag"],
        ["Delete", "Delete / Backspace"],
        ["Clear selection", "Esc"],
      ]
        .map(
          ([k, v]) =>
            '<div class="shortcut">' +
            esc(k) +
            "<kbd>" +
            esc(v) +
            "</kbd></div>",
        )
        .join("") +
        hint(
          "On macOS use Command instead of Ctrl. On a touch screen enable multi-select in the toolbar.",
        ),
      null,
    );
  },
};
const surfaceView = surface(ctx);
function scheduleSave() {
  clearTimeout(saveTimer);
  $("save-status").textContent = "Saving…";
  saveTimer = setTimeout(flush, 130);
}
function flush() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = 0;
    persist(ctx);
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flush();
});
window.addEventListener("pagehide", flush);
function travel(back) {
  const stack = back ? history : future;
  if (!stack.length) return;
  (back ? future : history).push(ctx.snapshot());
  Object.assign(ctx, stack.pop());
  ctx.selected.clear();
  panels();
  scheduleSave();
}
function put(kind, value, p) {
  const { doc: d, data } = ctx;
  if (d.items.length >= 250) throw Error("Use up to 250 objects per label.");
  let it;
  const prop = fieldFor(data.headers);
  if (kind === "field" || kind === "text")
    it = text(
      kind === "field" ? token(value) : "Text",
      0,
      0,
      d.w * 0.54,
      d.h * 0.2,
      14,
      { align: "center" },
    );
  else if (kind === "barcode" || kind === "qr") {
    const square = kind === "qr",
      side = Math.min(d.w, d.h) * 0.52;
    it = code(
      prop ? token(prop) : "12345678",
      0,
      0,
      square ? side : d.w * 0.72,
      square ? side : d.h * 0.3,
      square ? "qrcode" : "code128",
    );
  } else if (kind === "image")
    it = item("image", 0, 0, d.w * 0.35, d.h * 0.4, { src: value });
  else
    it = item(kind, 0, 0, d.w * 0.42, kind === "line" ? 0.5 : d.h * 0.24, {
      ink: "#28354a",
    });
  it.x = (p?.x ?? d.w / 2) - it.w / 2;
  it.y = (p?.y ?? d.h / 2) - it.h / 2;
  d.items.push(fit(it, d));
  ctx.selected = new Set([it.id]);
  tab = "settings";
  ctx.multi = false;
}
function duplicate(items) {
  if (!items.length || ctx.doc.items.length + items.length > 250) return;
  ctx.change(() => {
    const clones = items.map((i) =>
      fit({ ...i, x: i.x + 2, y: i.y + 2, id: id(), locked: false }, ctx.doc),
    );
    ctx.doc.items.push(...clones);
    ctx.selected = new Set(clones.map((i) => i.id));
  });
}
function remove() {
  if (!ctx.chosen().some((i) => !i.locked)) return;
  ctx.change(() => {
    ctx.doc.items = ctx.doc.items.filter(
      (i) => !ctx.selected.has(i.id) || i.locked,
    );
    ctx.selected.clear();
  });
}
const tools = [
  ["lab-undo", "Undo (Ctrl Z)", "undo-2", () => travel(true)],
  ["lab-redo", "Redo (Ctrl Shift Z)", "redo-2", () => travel(false)],
  [
    "multi",
    "Select multiple objects",
    "files",
    () => {
      ctx.multi = !ctx.multi;
      panels(false);
    },
  ],
  ["duplicate", "Duplicate", "copy", () => duplicate(ctx.chosen())],
  ["erase", "Delete selection", "trash-2", remove],
];
const views = [
  [
    "grid",
    "Toggle grid",
    "grid-3x3",
    () => {
      ctx.grid = !ctx.grid;
      panels(false);
    },
  ],
  [
    "magnet",
    "Snap to grid",
    "magnet",
    () => {
      ctx.snap = !ctx.snap;
      panels(false);
    },
  ],
  ["zoom-minus", "Zoom out", "zoom-out", () => surfaceView.zoom(-0.15)],
  ["zoom-fit", "Fit to workspace", null, () => surfaceView.zoom(0)],
  ["zoom-plus", "Zoom in", "zoom-in", () => surfaceView.zoom(0.15)],
];
for (const [target, group] of [
  ["object-tools", tools],
  ["view-tools", views],
]) {
  $(target).innerHTML = group
    .map(([key, title, i]) =>
      button(key, title, i, key === "zoom-fit" ? "100%" : ""),
    )
    .join("");
  for (const [key, , , fn] of group) $(key).onclick = fn;
}
function historyButtons() {
  $("lab-undo").disabled = !history.length;
  $("lab-redo").disabled = !future.length;
  $("duplicate").disabled = !ctx.selected.size;
  $("erase").disabled = !ctx.chosen().some((i) => !i.locked);
  for (const [name, value] of [
    ["grid", ctx.grid],
    ["magnet", ctx.snap],
    ["multi", ctx.multi],
  ])
    $(name).setAttribute("aria-pressed", value);
}
const insertTools = [
  ["text", "Text", "type"],
  ["barcode", "Barcode", "barcode"],
  ["qr", "QR code", "qr-code"],
  ["image", "Image", "image-plus"],
  ["rect", "Shape", "shapes"],
  ["line", "Line", "minus"],
];
function palette() {
  const pal = $("palette"),
    { data, doc } = ctx;
  const active =
    tab === "settings" && !matchMedia("(max-width: 900px)").matches
      ? "insert"
      : tab;
  $("studio").dataset.tab = active;
  for (const el of $("pal-tabs").children)
    el.setAttribute("aria-pressed", active === el.dataset.tab);
  if (active === "layers") {
    pal.innerHTML =
      '<div class="layer-list">' +
      doc.items
        .slice()
        .reverse()
        .map((it) => {
          const name = it.text || it.kind;
          return (
            '<div class="layer" data-key="' +
            it.id +
            '">' +
            button(null, name, null, name, pressed(ctx.selected.has(it.id))) +
            button(
              null,
              it.locked ? "Unlock" : "Lock",
              it.locked ? "lock" : "unlock",
            ) +
            button(
              null,
              it.hidden ? "Show" : "Hide",
              it.hidden ? "eye-off" : "eye",
            ) +
            "</div>"
          );
        })
        .join("") +
      "</div>" +
      hint("The first layer is on top. Select a layer to change its position.");
    for (const el of pal.querySelectorAll(".layer")) {
      const it = doc.items.find((i) => i.id === el.dataset.key);
      el.children[0].onclick = (e) => {
        ctx.select([it.id], ctx.multi || e.shiftKey);
        if (!ctx.multi && matchMedia("(max-width: 900px)").matches) {
          tab = "settings";
          panels(false);
        }
      };
      el.children[1].onclick = () => ctx.change(() => (it.locked = !it.locked));
      el.children[2].onclick = () => ctx.change(() => (it.hidden = !it.hidden));
    }
    return;
  }
  pal.innerHTML =
    '<div class="insert-grid">' +
    insertTools
      .map(([key, name, i]) => button("insert-" + key, "Add " + name, i, name))
      .join("") +
    "</div>" +
    '<div class="field-head"><h3>Data fields</h3>' +
    button("add-column", "Add field", "plus") +
    '</div><div class="data-chips">' +
    data.headers
      .map(
        (h, n) =>
          '<div class="field-chip">' +
          button(
            "field-" + n,
            "Insert " + h,
            "grip-vertical",
            h,
            'draggable="true"',
          ) +
          button("change-" + n, "Edit " + h, "pencil") +
          "</div>",
      )
      .join("") +
    "</div>" +
    (!data.headers.length ? hint("Add a field or import records.") : "") +
    button(
      "edit-fields",
      "Edit data",
      "table-2",
      "Edit data",
      "class=lab-link",
    );
  for (const [key] of insertTools)
    $("insert-" + key).onclick = safe(() =>
      key === "image" ? ctx.replaceImage(null) : ctx.insert(key),
    );
  $("add-column").onclick = () => editField(ctx);
  $("edit-fields").onclick = () => editRows(ctx);
  data.headers.forEach((h, i) => {
    $("field-" + i).onclick = safe(() => ctx.insert("field", h));
    $("field-" + i).ondragstart = (e) =>
      e.dataTransfer.setData("application/x-label-field", h);
    $("change-" + i).onclick = () => editField(ctx, i);
  });
}
function recordBar() {
  const { data, index } = ctx;
  $("data-bar").innerHTML =
    button(
      "table-view",
      (data.source || "Records") + " · Edit records",
      "table-2",
      data.source || "Records",
    ) +
    '<span id="data-count">' +
    data.headers.length +
    " fields · " +
    data.rows.length.toLocaleString() +
    " records</span>" +
    '<div id="pager">' +
    button("previous", "Previous record", "chevron-left") +
    '<label>Record <input id="record-index" aria-label="Current record" type="number" min="1" max="' +
    data.rows.length +
    '" value="' +
    (index + 1) +
    '"> of ' +
    data.rows.length.toLocaleString() +
    "</label>" +
    button("next-record", "Next record", "chevron-right") +
    "</div>";
  $("table-view").onclick = () => editRows(ctx);
  const go = (n) => {
    ctx.index = clamp(Math.round(n) || 0, 0, data.rows.length - 1);
    recordBar();
    paintIcons();
    surfaceView.refresh();
    scheduleSave();
  };
  $("previous").disabled = !index;
  $("next-record").disabled = index === data.rows.length - 1;
  $("previous").onclick = () => go(index - 1);
  $("next-record").onclick = () => go(index + 1);
  $("record-index").onchange = (e) => go(Number(e.target.value) - 1);
}
function panels(redraw = true) {
  historyButtons();
  palette();
  inspect(ctx);
  recordBar();
  $("size-caption").textContent =
    ctx.display(ctx.doc.w) + " × " + ctx.display(ctx.doc.h) + " " + ctx.unit;
  $("doc-name").innerHTML = esc(ctx.doc.name) + icon("pencil");
  paintIcons();
  if (redraw) surfaceView.refresh();
  else surfaceView.draw();
}
$("doc-name").onclick = () => saveAs(ctx);
$("size-caption").onclick = () => {
  ctx.select([]);
  tab = "settings";
  panels(false);
};
for (const el of $("pal-tabs").children)
  el.onclick = () => {
    tab = el.dataset.tab;
    panels(false);
  };
$("load-data").onclick = safe(() => importData(ctx));
$("designs").onclick = safe(() => library(ctx));
$("save-label").onclick = () => saveAs(ctx);
$("output-label").onclick = safe(() => output(ctx));
$("photo").onchange = (e) => {
  ctx.photo(e.target.files[0]);
  e.target.value = "";
};
window.addEventListener("keydown", (e) => {
  if ($("lab-modal").open || $("studio").inert) return;
  const cmd = e.ctrlKey || e.metaKey,
    key = e.key.toLowerCase();
  if (
    e.target.matches("input,textarea,select") &&
    !(cmd && ["s", "p"].includes(key))
  )
    return;
  let fn;
  if (cmd)
    fn = {
      z: () => travel(!e.shiftKey),
      y: () => travel(false),
      d: () => duplicate(ctx.chosen()),
      c: () => (clipboard = structuredClone(ctx.chosen())),
      v: () => duplicate(clipboard),
      a: () =>
        ctx.select(
          ctx.doc.items.filter((i) => !i.locked && !i.hidden).map((i) => i.id),
        ),
      s: () => saveAs(ctx),
      p: () => output(ctx),
    }[key];
  else if (["delete", "backspace"].includes(key)) fn = remove;
  else if (key === "escape") fn = () => ctx.select([]);
  else if (key.startsWith("arrow") && ctx.selected.size)
    fn = () =>
      ctx.change(() => {
        for (const it of ctx.chosen())
          if (!it.locked) {
            const step = e.shiftKey ? 1 : 0.1;
            it.x +=
              (Number(key === "arrowright") - Number(key === "arrowleft")) *
              step;
            it.y +=
              (Number(key === "arrowdown") - Number(key === "arrowup")) * step;
            fit(it, ctx.doc);
          }
      });
  if (fn) {
    e.preventDefault();
    safe(fn)();
  }
});
matchMedia("(max-width: 900px)").addEventListener("change", () =>
  panels(false),
);
try {
  const rest = await resume();
  if (rest) Object.assign(ctx, rest);
  $("save-status").textContent = rest ? "Saved on device" : "Local draft";
} catch {
  $("save-status").textContent = "Storage unavailable";
}
$("studio").inert = false;
panels();
initFormats()
  .then(() => {
    if ($("prop-format")) {
      inspect(ctx);
      paintIcons();
    }
  })
  .catch(warn);
if (new URLSearchParams(location.search).get("source") === "stocktake") {
  window.history.replaceState(null, "", location.pathname);
  await safe(() => importData(ctx, "stock"))();
}
