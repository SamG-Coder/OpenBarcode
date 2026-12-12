import { layout, presets } from "./model.js";
import {
  get,
  esc,
  field,
  input,
  info,
  btn,
  option,
  paint,
  modal,
  safe,
  exportOptions,
} from "./ui.js";
import { download, importFile } from "./files.js";
import * as db from "./store.js";

export function describe(template) {
  return template.fields
    .map((f) => f.label + (f.hold ? " (keep)" : ""))
    .concat(template.scanQty ? ["Quantity"] : [])
    .join(" → ");
}
export function options(all, current) {
  return all.map((l) => option(l.id, l.name, l.id === current)).join("");
}

export function editLayout(base, save) {
  const fields = structuredClone(base.fields);
  let unique = fields[base.unique];
  modal(
    base.id ? "Edit scan layout" : "New scan layout",
    field(
      "Layout name",
      input(
        "layout-name",
        base.name,
        'maxlength="65" placeholder="e.g. Aisle, item and batch"',
      ),
    ) +
      info(
        "Scan fields from top to bottom. Each field becomes an export column. Keep a value such as the location for the next item.",
      ) +
      '<div id="field-list"></div><button type="button" class="link" id="add-field">+ Add field</button>' +
      '<label class="check"><input id="scan-qty" type="checkbox" ' +
      (base.scanQty ? "checked" : "") +
      ">Scan or enter quantity as the final step</label>" +
      field(
        "Unique field · block duplicate scans",
        '<select id="unique"></select>',
      ) +
      field(
        "Default view and export",
        '<select id="default-view">' +
          option(
            "counts",
            "Group matching fields and total units",
            base.group,
          ) +
          option("log", "Keep each scan as a separate record", !base.group) +
          "</select>",
      ) +
      exportOptions(base.format),
    "Save layout",
    async () => {
      const template = layout({
        name: get("layout-name").value,
        id: base.id,
        fields,
        unique: fields.indexOf(unique),
        group: get("default-view").value === "counts",
        scanQty: get("scan-qty").checked,
        format: get("file-kind").value,
      });
      await save(template);
    },
  );
  function updateFields() {
    get("unique").innerHTML =
      option(-1, "None · allow repeated scans", !unique) +
      fields
        .map((f, i) => option(i, f.label || "Field " + (i + 1), f === unique))
        .join("");
    get("unique").onchange = (e) => {
      unique = fields[+e.target.value];
      if (unique) get("scan-qty").checked = false;
      get("scan-qty").disabled = !!unique;
    };
    get("scan-qty").disabled = fields.includes(unique);
  }
  function refresh() {
    if (!fields.includes(unique)) unique = undefined;
    updateFields();
    const list = get("field-list");
    list.innerHTML = fields
      .map(
        (f, i) =>
          '<div class="flow-field">' +
          input(
            "col-" + i,
            f.label,
            'maxlength="40" placeholder="Column name" aria-label="Field ' +
              (i + 1) +
              '"',
          ) +
          '<label class="check"><input type="checkbox" ' +
          (f.hold ? "checked" : "") +
          ">Keep</label>" +
          btn("arrow-up", "Move field up", i ? "" : "disabled") +
          btn(
            "arrow-down",
            "Move field down",
            i === fields.length - 1 ? "disabled" : "",
          ) +
          btn(
            "trash-2",
            "Remove field",
            fields.length === 1 ? "disabled" : "",
          ) +
          "</div>",
      )
      .join("");
    Array.from(list.children).forEach((row, i) => {
      const [name, hold, up, down, remove] = row.children;
      name.oninput = () => {
        fields[i].label = name.value;
        updateFields();
      };
      hold.querySelector("input").onchange = (e) =>
        (fields[i].hold = e.target.checked);
      const move = (offset) => {
        fields.splice(i + offset, 0, fields.splice(i, 1)[0]);
        refresh();
      };
      up.onclick = () => move(-1);
      down.onclick = () => move(1);
      remove.onclick = () => {
        fields.splice(i, 1);
        refresh();
      };
    });
    get("add-field").disabled = fields.length >= 12;
    paint();
  }
  get("add-field").onclick = () => {
    fields.push({ label: "", hold: false });
    refresh();
    get("col-" + (fields.length - 1)).focus();
  };
  refresh();
}
export function manageLayouts(all, save, remove, apply) {
  modal(
    "Scan layouts",
    '<div class="list">' +
      all
        .map((l, i) => {
          const builtIn = presets.some((p) => p.id === l.id);
          return (
            '<div class="modal-item" data-index="' +
            i +
            '"><button type="button" data-action="apply">' +
            esc(l.name) +
            "<small>" +
            esc(describe(l)) +
            "</small></button>" +
            (builtIn
              ? ""
              : btn("pencil", "Edit " + l.name, 'data-action="edit"')) +
            btn("copy", "Duplicate " + l.name, 'data-action="copy"') +
            btn("download", "Download layout", 'data-action="download"') +
            (builtIn
              ? ""
              : btn("trash-2", "Delete " + l.name, 'data-action="delete"')) +
            "</div>"
          );
        })
        .join("") +
      "</div>" +
      info(
        "Select a layout to use it. Existing counts keep their original fields. Download a layout to use it on another device.",
      ) +
      '<div class="row"><button type="button" id="load-layout" class="bordered">Import layout</button><input type="file" id="layout-file" accept=".json" hidden><button type="button" class="primary" id="make-layout">New layout</button></div>',
  );
  get("make-layout").onclick = () =>
    editLayout({ ...presets[0], id: null, name: "" }, save);
  get("load-layout").onclick = () => get("layout-file").click();
  get("layout-file").onchange = safe(async (e) => {
    const payload = JSON.parse(await importFile(e.target.files[0]));
    if (payload?.type !== "openbarcode-layout" || payload.version !== 1)
      throw Error("Choose an OpenBarcode layout JSON file.");
    editLayout({ ...layout(payload.layout), id: null }, save);
  });
  document.querySelectorAll("[data-action]").forEach(
    (button) =>
      (button.onclick = safe(async () => {
        const item = all[+button.closest("[data-index]").dataset.index];
        switch (button.dataset.action) {
          case "apply":
            return apply(item);
          case "edit":
            return editLayout(item, save);
          case "copy":
            return editLayout(
              { ...item, name: (item.name + " copy").slice(0, 65), id: null },
              save,
            );
          case "download":
            return download(item.name + " layout", "json", {
              type: "openbarcode-layout",
              version: 1,
              layout: item,
            });
          case "delete":
            return modal(
              "Delete layout?",
              info(
                "Removing “" + item.name + "” leaves all saved counts intact.",
              ),
              "Delete layout",
              () => remove(item.id),
            );
        }
      })),
  );
}
