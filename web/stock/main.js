import {
  backup,
  maxBackupScans,
  keyOf,
  newCount,
  presets,
  quantity,
  record,
  report,
  restore,
} from "./model.js";
import * as db from "./store.js";
import {
  get,
  esc,
  field,
  info,
  icon,
  input,
  option,
  btn,
  exportOptions,
  paint,
  modal,
  safe,
  warn,
} from "./ui.js";
import { options, manageLayouts } from "./layouts.js";
import { ledger } from "./ledger.js";
import { download, jsonFile, maxImportBytes, tables } from "./files.js";
import { bindCapture } from "./capture.js";
import { importData } from "./import.js";

const popup = get("popup"),
  scan = get("scan-input"),
  qty = get("qty");
const table = ledger(editRow, removeExpected);
const stopCamera = bindCapture(accept);
let session,
  entries,
  all = [],
  values = [],
  sources = [],
  step = 0,
  pending = Promise.resolve();
const uniqueValues = new Set();
function contextFields(s = {}) {
  return [
    ["site", "Site or warehouse"],
    ["operator", "Operator"],
    ["reference", "Count reference"],
  ]
    .map(([key, name]) =>
      field(
        name + " (optional)",
        '<input id="count-' +
          key +
          '" class="plain-input" maxlength="90" value="' +
          esc(s[key] || "") +
          '">',
      ),
    )
    .join("");
}
function readContext() {
  return Object.fromEntries(
    ["site", "operator", "reference"].map((k) => [
      k,
      get("count-" + k).value.trim(),
    ]),
  );
}
const data = () => ({ session, entries });
const hasData = () => entries.length || session.expected.length;
const date = (iso) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
function status(state = "") {
  get("save-state").className = state;
  get("save-state").textContent =
    state === "pending"
      ? "Saving…"
      : state === "failed"
        ? "Save failed"
        : "Saved on device";
}
async function change(args) {
  const { write, previous } = args;
  const index = session.layout.unique;
  if (
    index >= 0 &&
    write &&
    previous?.values[index] !== write.values[index] &&
    uniqueValues.has(write.values[index])
  ) {
    throw Error(
      session.layout.fields[index].label + " already counted. No units added.",
    );
  }
  status("pending");
  try {
    await db.change(session, args);
    if (index >= 0) {
      if (previous) uniqueValues.delete(previous.values[index]);
      if (write) uniqueValues.add(write.values[index]);
    }
    status();
  } catch (e) {
    status("failed");
    throw e;
  }
}
function templateList() {
  const layouts = [...all];
  const current = layouts.findIndex((l) => l.id === session.layout.id);
  if (current >= 0) layouts.splice(current, 1, session.layout);
  else layouts.unshift(session.layout);
  return layouts;
}
function focusInput() {
  if (!session.closed && !popup.open && matchMedia("(pointer: fine)").matches)
    scan.focus({ preventScroll: true });
}
function render(reset = false) {
  get("session-name").textContent = session.name;
  get("session-info").textContent = [
    session.site,
    session.operator,
    session.reference,
  ]
    .filter(Boolean)
    .join(" · ");
  get("session-info").title = get("session-info").textContent;
  get("rename").disabled = session.closed;
  get("phase").textContent = session.closed
    ? "Completed session"
    : "Current session";
  get("finish").innerHTML = session.closed
    ? icon("rotate-ccw") + "Reopen"
    : icon("check-check") + "Finish count";
  get("layout").innerHTML = options(templateList(), session.layout.id);
  get("layout").disabled = session.closed;
  get("closed").hidden = !session.closed;
  get("capture-tools").hidden = session.closed;
  if (reset) {
    get("filter").value = "";
    scan.value = "";
    qty.value = 1;
    get("tip").textContent =
      "Use a camera, upload an image or scan with a keyboard scanner and press Enter.";
    get("tip").classList.remove("success");
    resetDraft(true);
  }
  table.rebuild(data(), reset);
}
async function activate(next) {
  stopCamera();
  ({ session, entries } = next);
  uniqueValues.clear();
  if (session.layout.unique >= 0)
    for (const row of entries)
      uniqueValues.add(row.values[session.layout.unique]);
  get("stock-error").hidden = true;
  status();
  render(true);
  popup.close();
  focusInput();
}
function resetDraft(clear = false) {
  const fields = session.layout.fields;
  values = fields.map((f, i) => (f.hold && !clear ? values[i] || "" : ""));
  sources = fields.map((f, i) => (values[i] ? sources[i] : ""));
  step = values.indexOf("");
  renderDraft();
}
function renderDraft() {
  const fields = session.layout.fields,
    steps = fields.map((f) => f.label);
  if (session.layout.scanQty) steps.push("Quantity");
  get("steps").innerHTML =
    steps.length === 1
      ? ""
      : steps
          .map((s, i) => {
            const selected = i === step,
              done = !!values[i];
            return (
              '<button type="button" class="chip ' +
              (selected ? "current" : done ? "done" : "") +
              '" data-step="' +
              i +
              '" title="' +
              esc(s) +
              (done ? " · " + esc(values[i]) : "") +
              '">' +
              (done
                ? icon(fields[i]?.hold ? "lock-keyhole" : "check")
                : i + 1) +
              "<span>" +
              esc(s) +
              (done ? " · " + esc(values[i]) : "") +
              "</span></button>"
            );
          })
          .join("") +
        (values.some(Boolean)
          ? '<button class="link" id="clear-draft">Reset fields</button>'
          : "");
  document.querySelectorAll("[data-step]").forEach(
    (b) =>
      (b.onclick = () => {
        step = +b.dataset.step;
        scan.value = "";
        renderDraft();
        scan.focus();
      }),
  );
  if (get("clear-draft"))
    get("clear-draft").onclick = () => {
      resetDraft(true);
      scan.value = "";
      focusInput();
    };
  get("qty-row").hidden = qty.disabled =
    session.layout.scanQty || session.layout.unique >= 0;
  get("scan-label").textContent = steps[step];
  get("step-hint").textContent =
    steps.length > 1 ? "Step " + (step + 1) + " of " + steps.length : "";
  scan.placeholder =
    step === fields.length
      ? "Enter quantity"
      : "Scan or type " + steps[step].toLowerCase();
  scan.inputMode = step === fields.length ? "numeric" : "text";
  paint();
}
async function submit(value, source) {
  if (session.closed) throw Error("Reopen this count first.");
  if (!value.trim()) throw Error("Enter a scan value first.");
  const definition = session.layout;
  const draft = values.slice(),
    media = sources.slice();
  const isUnits = step === draft.length;
  if (!isUnits) {
    draft[step] = value;
    media[step] = source;
  }
  const next = draft.indexOf("");
  if (next >= 0 || (!isUnits && definition.scanQty)) {
    values = draft;
    sources = media;
    step = next >= 0 ? next : draft.length;
    renderDraft();
    focusInput();
    return;
  }
  const n = definition.unique >= 0 ? 1 : quantity(isUnits ? value : qty.value);
  const readings = [...new Set(media)];
  const item = record(
    session,
    draft,
    n,
    readings.length === 1 ? readings[0] : "Mixed",
  );
  await change({ write: item });
  entries.push(item);
  values = draft;
  sources = media;
  table.append(item);
  const tip = get("tip");
  tip.classList.add("success");
  tip.textContent = "Added " + n + " × " + draft.join(" · ");
  resetDraft();
  focusInput();
}
// Serialize submissions from rapid keyboard scanners while IndexedDB commits.
function accept(value, source) {
  const id = session.id;
  const task = pending.then(async () => {
    if (id !== session.id) throw Error("Session changed. Scan again.");
    get("stock-error").hidden = true;
    await submit(value, source);
  });
  pending = task.catch(() => {});
  return task;
}
get("scan-form").onsubmit = safe(async (e) => {
  e.preventDefault();
  const value = scan.value;
  scan.value = "";
  try {
    await accept(value, "Keyboard");
  } catch (e) {
    if (!scan.value) scan.value = value;
    throw e;
  }
});
get("minus").onclick = () => {
  qty.value = Math.max(1, (+qty.value || 1) - 1);
  focusInput();
};
get("plus").onclick = () => {
  qty.value = Math.min(999999999, (+qty.value || 0) + 1);
  focusInput();
};
popup.addEventListener("close", focusInput);

function newSession(template = session.layout) {
  const list = templateList().filter((t) => t.id !== template.id);
  list.unshift(template);
  modal(
    "New stocktake",
    field(
      "Session name",
      input("new-name", "", 'maxlength=90 placeholder="e.g. Warehouse A"'),
    ) +
      field(
        "Scan layout",
        '<select id="new-layout">' + options(list, template.id) + "</select>",
      ) +
      contextFields({ site: session.site, operator: session.operator }) +
      info("Your current count will stay in Sessions."),
    "Start count",
    async () => {
      const next = newCount(
        get("new-name").value,
        list.find((l) => l.id === get("new-layout").value),
      );
      Object.assign(next, readContext());
      await activate(await db.create(next));
    },
  );
  get("new-name").focus();
}
async function apply(template) {
  await pending;
  if (hasData() || session.closed) {
    newSession(template);
    return;
  }
  await change({ update: { layout: template } });
  await activate(data());
}
get("layout").onchange = safe(async (e) => {
  const id = e.target.value;
  e.target.value = session.layout.id;
  stopCamera();
  await apply(all.find((t) => t.id === id));
});
async function refreshTemplates() {
  all = [...presets, ...(await db.layouts())];
}
get("layouts").onclick = safe(async () => {
  await pending;
  await refreshTemplates();
  manageLayouts(
    all,
    async (template) => {
      if (
        all.some(
          (t) =>
            t.id !== template.id &&
            t.name.toLowerCase() === template.name.toLowerCase(),
        )
      )
        throw Error("Choose a different layout name.");
      await db.saveLayout(template);
      await refreshTemplates();
      if (!hasData() && !session.closed) await apply(template);
      else {
        get("layout").innerHTML = options(templateList(), session.layout.id);
        modal(
          "Layout saved",
          info(
            "Use “" +
              template.name +
              "” in a new stocktake. Your current count keeps its original layout.",
          ),
          "New count",
          () => {
            newSession(template);
            return false;
          },
        );
        return false;
      }
    },
    async (id) => {
      await db.removeLayout(id);
      await refreshTemplates();
      get("layout").innerHTML = options(templateList(), session.layout.id);
    },
    apply,
  );
});
get("new-session").onclick = safe(async () => {
  await pending;
  newSession();
});
get("rename").onclick = () =>
  modal(
    "Session details",
    field("Session name", input("name", session.name, "maxlength=90")) +
      contextFields(session),
    "Save",
    async () => {
      const name = get("name").value.trim();
      if (!name) throw Error("Enter a session name.");
      await change({ update: { name, ...readContext() } });
      render();
    },
  );
get("sessions").onclick = safe(async () => {
  await pending;
  const list = await db.sessions();
  modal(
    "Stocktake sessions",
    '<div class="list">' +
      list
        .map(
          (s, i) =>
            '<div class="modal-item" data-n="' +
            i +
            '"><button type="button" class="pick">' +
            esc(s.name) +
            (s.id === session.id ? " · Current" : "") +
            "<small>" +
            esc(s.layout.name) +
            " · " +
            s.units +
            " units · " +
            (s.closed ? "Completed" : "Open") +
            "</small><small>" +
            esc(date(s.updated)) +
            "</small></button>" +
            btn("trash-2", "Delete " + s.name) +
            "</div>",
        )
        .join("") +
      '</div><div class="row field"><button type="button" id="restore" class="link">Restore backup</button><button type="button" class="primary" id="new-from-list">New count</button></div>',
  );
  document.querySelectorAll("[data-n]").forEach((el) => {
    const s = list[+el.dataset.n];
    el.querySelector(".pick").onclick = safe(async () =>
      activate(await db.openCount(s.id)),
    );
    el.querySelector(".icon").onclick = () =>
      modal(
        "Delete this session?",
        info(
          "This permanently deletes “" +
            s.name +
            "” and all " +
            s.records +
            " records stored in this browser.",
        ),
        "Delete session",
        async () => {
          await db.change(s, { remove: true });
          if (session.id === s.id) await activate(await db.start());
        },
      );
  });
  get("new-from-list").onclick = () => newSession();
  get("restore").onclick = () => openImport("backup");
});
get("finish").onclick = safe(async () => {
  await pending;
  modal(
    session.closed ? "Reopen count?" : "Finish this count?",
    info(
      session.closed
        ? "Allow new scans and corrections for this session."
        : "The session will be saved and locked for review. You can reopen it at any time.",
    ),
    session.closed ? "Reopen" : "Finish count",
    async () => {
      await change({ update: { closed: !session.closed } });
      render(true);
    },
  );
});

async function correct(row, write = null) {
  const i = entries.indexOf(row);
  if (i < 0) throw Error("This entry has already changed.");
  await change({ previous: row, write });
  if (write) entries[i] = write;
  else entries.splice(i, 1);
  render();
  get("tip").textContent = write
    ? "Record updated."
    : "Removed " + row.quantity + " × " + row.values.join(" · ");
}
function deleteRecord(row, action) {
  modal(
    action + "?",
    info(
      "Remove " +
        row.quantity +
        " × " +
        row.values.join(" · ") +
        " from this count?",
    ),
    action,
    () => correct(row),
  );
}
get("undo").onclick = safe(async () => {
  await pending;
  if (entries.length) deleteRecord(entries.at(-1), "Undo last scan");
});
function editRow(row, group) {
  if (group) {
    const ids = entries.filter((r) => keyOf(r) === keyOf(row)).reverse();
    modal(
      "Group details",
      info(
        row.values.join(" · ") +
          " — " +
          row.quantity +
          " units across " +
          row.scans +
          " records",
      ) +
        '<div class="list">' +
        ids
          .map(
            (r, i) =>
              '<div class="modal-item"><button type="button" data-row="' +
              i +
              '" ' +
              (session.closed ? "disabled" : "") +
              ">" +
              r.quantity +
              " units · " +
              esc(date(r.at)) +
              "<small>" +
              esc(r.source) +
              "</small></button>" +
              (session.closed ? "" : icon("pencil")) +
              "</div>",
          )
          .join("") +
        "</div>" +
        (session.closed
          ? ""
          : info(
              ids.length
                ? "Choose a record above to adjust it, or add more units."
                : "No counts yet for this item.",
            )),
      session.closed ? null : "Add units",
      () => {
        editRow({ values: row.values, quantity: 1 }, false);
        return false;
      },
    );
    document.querySelectorAll("[data-row]").forEach(
      (b) =>
        (b.parentElement.onclick = () => {
          if (!session.closed) editRow(ids[+b.dataset.row], false);
        }),
    );
    return;
  }
  modal(
    row.id ? "Edit record" : "Add units",
    session.layout.fields
      .map((f, i) =>
        field(f.label, input("edit-" + i, row.values[i], "maxlength=8192")),
      )
      .join("") +
      field(
        "Quantity",
        input(
          "edit-qty",
          row.quantity,
          session.layout.unique >= 0
            ? "readonly"
            : 'type="number" min="1" max="999999999"',
        ),
      ) +
      (row.id
        ? '<div class="field"><button type="button" id="delete-row" class="link danger">Delete record</button></div>'
        : ""),
    "Save record",
    async () => {
      const values = session.layout.fields.map(
        (_, i) => get("edit-" + i).value,
      );
      const item = record(
        session,
        values,
        get("edit-qty").value,
        row.id ? "Edited" : "Manual",
        row.at,
      );
      if (row.id) {
        item.operator = row.operator;
        await correct(row, item);
      } else {
        await change({ write: item });
        entries.push(item);
        table.append(item);
      }
    },
  );
  if (row.id)
    get("delete-row").onclick = () => deleteRecord(row, "Delete record");
}

function openImport(type) {
  importData(
    session,
    type,
    async (expected) => {
      await change({ update: { expected } });
      render(true);
    },
    async (json) => {
      const copy = restore(json);
      await activate(await db.create(copy.session, copy.entries));
    },
  );
}
get("expected").onclick = () => openImport("expected");
get("import").onclick = () =>
  openImport(session.closed ? "backup" : "expected");
function removeExpected() {
  modal(
    "Remove expected quantities?",
    info("Recorded scans will stay in the count."),
    "Remove list",
    async () => {
      await change({ update: { expected: [] } });
      render(true);
    },
  );
}

get("print-labels").onclick = safe(async () => {
  await pending;
  sessionStorage.setItem("label-source", session.id);
  location.assign(new URL("labels/?source=stocktake", document.baseURI));
});
get("export").onclick = safe(async () => {
  await pending;
  const current = table.view();
  modal(
    "Export stocktake",
    info(
      session.name +
        " · " +
        session.units +
        " units · " +
        entries.length +
        " records. Exports include every record regardless of the current filter.",
    ) +
      exportOptions(session.layout.format) +
      '<div id="view-choice">' +
      field(
        "Table",
        '<select id="export-view">' +
          option("counts", "Grouped counts", current === "counts") +
          option("log", "Individual scan log", current === "log") +
          option("changes", "Change history", false) +
          "</select>",
      ) +
      '</div><div id="file-help"></div>',
    "Download",
    async () => {
      const kind = get("file-kind").value;
      const view = get("export-view").value;
      if (kind === "json") {
        const file = jsonFile(backup(session, entries));
        if (file.size > maxImportBytes || entries.length > maxBackupScans) {
          modal(
            "Download as an archive?",
            info(
              "This count exceeds the restore limit of 100,000 records or 32 MiB. You can keep the complete JSON file for external use. OpenBarcode cannot restore it as a session. Keep your original browser data.",
            ),
            "Download archive",
            () => download(session.name + " archive", kind, file),
          );
          return false;
        }
        return download(session.name + " backup", kind, file);
      }
      const sheets = report(session, entries, view);
      const result = await tables(kind, kind === "xlsx" ? sheets : [sheets[0]]);
      download(
        session.name + (kind === "xlsx" ? "" : " " + sheets[0].name),
        kind,
        result,
      );
    },
  );
  const explain = () => {
    const type = get("file-kind").value;
    get("view-choice").hidden = type === "xlsx" || type === "json";
    get("file-help").innerHTML = info(
      type === "xlsx"
        ? "Includes grouped counts, the scan log, a summary and change history. Barcode columns keep leading zeroes."
        : type === "json"
          ? "Restores the session, layout, records and expected stock on another device. Restore supports up to 100,000 records and 32 MiB."
          : "UTF-8 text. Import barcode columns as text to keep leading zeroes. Formula-like values receive a leading apostrophe.",
    );
  };
  get("file-kind").onchange = explain;
  explain();
});
try {
  const initial = await db.start();
  await refreshTemplates();
  get("desk").inert = false;
  await activate(initial);
} catch (e) {
  status("failed");
  warn(
    "Cannot open saved counts. Enable site storage and reload. " + e.message,
  );
}
