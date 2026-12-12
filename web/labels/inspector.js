import {
  $,
  button,
  icon,
  esc,
  input,
  number,
  select,
  field,
  check,
  hint,
  pressed,
  row,
  paintIcons,
  safe,
} from "./ui.js";
import { sizes, fonts, token, resize, fit, clamp, round } from "./model.js";
import { formats } from "./render.js";
import { bounds } from "./surface.js";
const heading = (s, i) => "<h3>" + icon(i) + esc(s) + "</h3>";
const color = (key, label, v) =>
  field(
    label,
    '<div class="ink-field"><input aria-label="' +
      label +
      '" type="color" id="prop-' +
      key +
      '" value="' +
      esc(v) +
      '"><span>' +
      esc(v.toUpperCase()) +
      "</span></div>",
  );
const arrangement = [
  ["left", "Align left", "arrow-left-to-line"],
  ["center", "Centre horizontally", "align-horizontal-justify-center"],
  ["right", "Align right", "arrow-right-to-line"],
  ["top", "Align top", "arrow-up-to-line"],
  ["middle", "Centre vertically", "align-vertical-justify-center"],
  ["bottom", "Align bottom", "arrow-down-to-line"],
];
const attrs = [
  "text",
  "ink",
  "font",
  "size",
  "format",
  "margin",
  "ecc",
  "weight",
  "radius",
  "align",
  "italic",
  "bold",
  "upper",
  "outline",
];
let list = [];
export async function initFormats() {
  list = await formats();
}
function labelSetup(ctx) {
  const doc = ctx.doc,
    scale = ctx.unit === "mm" ? 1 : 25.4;
  const matched = sizes.findIndex(
    ([, w, h]) => (w === doc.w && h === doc.h) || (w === doc.h && h === doc.w),
  );
  const choices = [
    ["custom", "Custom size"],
    ...sizes.map(([v, w, h], i) => [i, v + " · " + w + " × " + h + " mm"]),
  ];
  $("inspector").innerHTML =
    heading("Label setup", "settings-2") +
    select(
      "preset-size",
      "Label size",
      choices,
      matched < 0 ? "custom" : matched,
    ) +
    row(
      number(
        "label-w",
        "Width · " + ctx.unit,
        ctx.display(doc.w),
        round(5 / scale),
        round(500 / scale),
      ),
      number(
        "label-h",
        "Height · " + ctx.unit,
        ctx.display(doc.h),
        round(5 / scale),
        round(500 / scale),
      ),
    ) +
    field(
      "Orientation",
      '<div class="lab-group">' +
        button(
          "portrait",
          "Portrait",
          "rectangle-vertical",
          "Portrait",
          pressed(doc.h > doc.w),
        ) +
        button(
          "landscape",
          "Landscape",
          "rectangle-horizontal",
          "Landscape",
          pressed(doc.h <= doc.w),
        ) +
        "</div>",
    ) +
    color("bg", "Background", doc.bg) +
    "<hr>" +
    heading("Workspace", "sliders-horizontal") +
    row(
      select(
        "units",
        "Units",
        [
          ["mm", "mm"],
          ["in", "Inches"],
        ],
        ctx.unit,
      ),
      select(
        "snap-step",
        "Grid spacing",
        [0.25, 0.5, 1, 2, 5, 10].map((v) => [v, v + " mm"]),
        ctx.step,
      ),
    ) +
    check("grid-check", "Show grid", ctx.grid) +
    check("snap-check", "Snap to grid", ctx.snap) +
    hint("Select an object to edit it. Hold Shift to select more than one.") +
    button(
      "help-label",
      "Keyboard shortcuts",
      null,
      "Keyboard shortcuts",
      "class=lab-link",
    );
  $("preset-size").onchange = (e) => {
    if (e.target.value === "custom") {
      $("label-w").focus();
      return;
    }
    const [, w, h, paper] = sizes[+e.target.value];
    ctx.change(() => {
      resize(doc, w, h);
      doc.paper = paper || "roll";
    });
  };
  for (const key of ["w", "h"]) {
    const el = $("label-" + key);
    el.onchange = () => {
      if (!el.reportValidity()) return;
      const val = clamp(round(+el.value * scale), 5, 500);
      ctx.change(() =>
        resize(doc, key === "w" ? val : doc.w, key === "h" ? val : doc.h),
      );
    };
  }
  for (const id of ["portrait", "landscape"])
    $(id).onclick = () => {
      if ((id === "portrait") !== doc.h > doc.w)
        ctx.change(() => resize(doc, doc.h, doc.w));
    };
  $("units").onchange = (e) => {
    ctx.unit = e.target.value;
    ctx.panels();
  };
  $("grid-check").onchange =
    $("snap-check").onchange =
    $("snap-step").onchange =
      () => {
        ctx.grid = $("grid-check").checked;
        ctx.snap = $("snap-check").checked;
        ctx.step = +$("snap-step").value;
        ctx.panels();
      };
  $("help-label").onclick = ctx.help;
  live(ctx, $("prop-bg"), (v) => (doc.bg = v));
}
function live(ctx, el, assign) {
  let before;
  el.oninput = () => {
    before ??= ctx.snapshot();
    assign(el.value);
    if (el.type === "color")
      el.nextElementSibling.textContent = el.value.toUpperCase();
    ctx.render();
  };
  el.onchange = () => {
    if (before) ctx.commit(before, false);
    before = null;
  };
}
function align(ctx, key) {
  const chosen = ctx.chosen().filter((i) => !i.locked),
    b = chosen.length > 1 ? bounds(chosen) : { ...ctx.doc, x: 0, y: 0 };
  ctx.change(() => {
    if (key === "space-x" || key === "space-y") {
      const axis = key === "space-x" ? "x" : "y",
        size = axis === "x" ? "w" : "h";
      const items = chosen.sort((a, b) => a[axis] - b[axis]);
      const gap =
        (b[size] - items.reduce((n, i) => n + i[size], 0)) / (items.length - 1);
      let cursor = b[axis];
      for (const i of items) {
        i[axis] = round(cursor);
        cursor += i[size] + gap;
        fit(i, ctx.doc);
      }
      return;
    }
    for (const i of chosen) {
      if (["left", "center", "right"].includes(key))
        i.x = round(
          b.x + ((b.w - i.w) * ["left", "center", "right"].indexOf(key)) / 2,
        );
      else
        i.y = round(
          b.y + ((b.h - i.h) * ["top", "middle", "bottom"].indexOf(key)) / 2,
        );
    }
  });
}
function formatControl(it) {
  const choices = list.length
    ? list.map((f) => [f.id, f.name])
    : [[it.format, it.format]];
  return (
    select("prop-format", "Barcode format", choices, it.format) +
    row(
      number("prop-margin", "Quiet zone", it.margin, 0, 32, 1),
      it.format === "qrcode"
        ? select("prop-ecc", "Correction", ["L", "M", "Q", "H"], it.ecc || "M")
        : "",
    ) +
    button(
      "bar-sample",
      "Use sample value",
      null,
      "Use format example",
      "class=lab-link",
    )
  );
}
export function inspect(ctx) {
  const chosen = ctx.chosen(),
    it = chosen[0],
    many = chosen.length > 1;
  if (!it) {
    labelSetup(ctx);
    return;
  }
  const headingText = many
    ? chosen.length + " selected"
    : it.kind === "barcode"
      ? "Barcode"
      : it.kind === "text"
        ? "Text"
        : it.kind === "image"
          ? "Image"
          : "Shape";
  const closed = chosen.some((v) => v.locked);
  const change = (fn) =>
    ctx.change(() => {
      for (const i of chosen) fn(i);
    });
  let html =
    '<div class="lab-row prop-title">' +
    heading(headingText, "settings-2") +
    button("unselect", "Label setup", "x") +
    "</div>";
  html +=
    '<div class="lab-group">' +
    button("move-up", "Bring forward", "arrow-up") +
    button("move-down", "Send backward", "arrow-down") +
    button("turn", "Rotate 90°", "rotate-cw") +
    button(
      "freeze",
      closed ? "Unlock selection" : "Lock selection",
      closed ? "lock" : "unlock",
    ) +
    "</div>";
  if (closed) html += hint("Unlock to edit these objects.");
  else {
    if (!many) {
      if (["text", "barcode"].includes(it.kind)) {
        html +=
          field(
            "Content",
            '<textarea id="prop-text" rows="2" maxlength="8192">' +
              esc(it.text) +
              "</textarea>",
          ) +
          select(
            "bind-field",
            "Insert data field",
            [
              ["", "Choose a field…"],
              ...ctx.data.headers.map((h, n) => [n, h]),
            ],
            "",
          );
        if (it.kind === "text") {
          html +=
            row(
              select("prop-font", "Typeface", fonts, it.font),
              number("prop-size", "Size · pt", it.size, 1, 500),
            ) +
            '<div class="lab-group">' +
            ["bold", "italic", "upper"]
              .map((k, n) =>
                button(
                  "p-" + k,
                  ["Bold", "Italic", "Uppercase"][n],
                  ["bold", "italic", "case-upper"][n],
                  "",
                  pressed(it[k]),
                ),
              )
              .join("") +
            ["left", "center", "right"]
              .map((k) =>
                button(
                  "a-" + k,
                  "Text " + k,
                  "align-" + k,
                  "",
                  pressed(it.align === k),
                ),
              )
              .join("") +
            "</div>" +
            hint("Text shrinks to fit its box. Use Enter for a new line.");
        } else html += formatControl(it);
      } else if (it.kind === "image")
        html += button(
          "replace-img",
          "Replace image",
          "image-plus",
          "Replace image",
          "class=outlined",
        );
      else if (it.kind !== "line") {
        html +=
          select(
            "shape-type",
            "Shape",
            [
              ["rect", "Rectangle"],
              ["ellipse", "Ellipse"],
            ],
            it.kind,
          ) + check("prop-outline", "Outline only", it.outline);
        if (it.outline)
          html += number(
            "prop-weight",
            "Outline · mm",
            it.weight || 0.4,
            0.1,
            50,
          );
        if (it.kind === "rect")
          html += number(
            "prop-radius",
            "Corner radius · mm",
            it.radius || 0,
            0,
            250,
          );
      }
      if (it.kind !== "image") html += color("ink", "Colour", it.ink);
      html +=
        "<hr><h4>Position & size · " +
        ctx.unit +
        "</h4>" +
        row(
          ...["x", "y"].map((k) =>
            number("prop-" + k, k.toUpperCase(), ctx.display(it[k]), 0, 500),
          ),
        ) +
        row(
          ...["w", "h"].map((k, i) =>
            number(
              "prop-" + k,
              i ? "Height" : "Width",
              ctx.display(it[k]),
              0,
              500,
            ),
          ),
        );
    }
    html +=
      "<h4>Align to " +
      (many ? "selection" : "label") +
      '</h4><div class="lab-group">' +
      arrangement
        .map(([id, label, i]) => button("align-" + id, label, i))
        .join("") +
      "</div>";
    if (chosen.length > 2)
      html +=
        '<div class="lab-group">' +
        button("align-space-x", "Space horizontally", "columns-3", "Across") +
        button("align-space-y", "Space vertically", "rows-3", "Down") +
        "</div>";
  }
  $("inspector").innerHTML = html;
  $("unselect").onclick = () => ctx.select([]);
  $("turn").disabled = $("move-up").disabled = $("move-down").disabled = closed;
  $("freeze").onclick = () => change((i) => (i.locked = !closed));
  $("move-up").onclick = () => ctx.order(1);
  $("move-down").onclick = () => ctx.order(-1);
  $("turn").onclick = () =>
    change((i) => {
      const { w, h } = i;
      i.rotation = (i.rotation + 90) % 360;
      i.w = h;
      i.h = w;
      i.x += (w - h) / 2;
      i.y += (h - w) / 2;
      fit(i, ctx.doc);
    });
  if (closed) return;
  for (const [k] of [...arrangement, ["space-x"], ["space-y"]]) {
    const btn = $("align-" + k);
    if (btn) btn.onclick = () => align(ctx, k);
  }
  if (many) return;
  if ($("replace-img"))
    $("replace-img").onclick = () => ctx.replaceImage(it.id);
  if ($("shape-type"))
    $("shape-type").onchange = (e) => change((i) => (i.kind = e.target.value));
  if ($("bar-sample"))
    $("bar-sample").onclick = () =>
      change(
        (i) => (i.text = list.find((f) => f.id === i.format)?.sample || i.text),
      );
  if ($("bind-field"))
    $("bind-field").onchange = (e) => {
      if (!e.target.value) return;
      const value = token(ctx.data.headers[+e.target.value]),
        area = $("prop-text");
      const simple =
        /^\{\{[^{}]+\}\}$/.test(it.text) ||
        it.text === "Text" ||
        it.kind === "barcode";
      change(
        (i) =>
          (i.text = simple
            ? value
            : it.text.slice(0, area.selectionStart) +
              value +
              it.text.slice(area.selectionEnd)),
      );
    };
  for (const k of ["x", "y", "w", "h", ...attrs]) {
    const el = $("prop-" + k);
    if (!el) continue;
    if (["text", "ink"].includes(k)) live(ctx, el, (v) => (it[k] = v));
    else
      el.onchange = () => {
        if (!el.reportValidity()) return;
        change((i) => {
          let v =
            el.type === "number"
              ? Number(el.value)
              : el.type === "checkbox"
                ? el.checked
                : el.value;
          if (["x", "y", "w", "h"].includes(k) && ctx.unit === "in")
            v = round(v * 25.4);
          if (k === "format")
            i.margin = list.find((f) => f.id === v)?.group.startsWith("1D")
              ? 10
              : 4;
          i[k] = v;
          fit(i, ctx.doc);
        });
      };
  }
  for (const k of ["bold", "italic", "upper"])
    if ($("p-" + k)) $("p-" + k).onclick = () => change((i) => (i[k] = !i[k]));
  for (const k of ["left", "center", "right"])
    if ($("a-" + k)) $("a-" + k).onclick = () => change((i) => (i.align = k));
}
