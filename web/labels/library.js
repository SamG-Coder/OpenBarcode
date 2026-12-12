import { openDB } from "idb";
import { starter, designFile, readDesign } from "./model.js";
import {
  $,
  button,
  check,
  download,
  esc,
  hint,
  input,
  modal,
  safe,
  select,
} from "./ui.js";

let db,
  revision = 0,
  lastData;
export async function resume() {
  db = await openDB("openbarcode-labels", 1, {
    upgrade(store) {
      store.createObjectStore("templates");
      store.createObjectStore("draft");
    },
  });
  const tx = db.transaction("draft");
  const [draft, data] = await Promise.all([
    tx.store.get("design"),
    tx.store.get("records"),
  ]);
  if (draft && data) {
    revision = draft.revision;
    lastData = data;
    return { doc: draft.doc, index: draft.index, data };
  }
}
// The large record set is only stored when it changes, never on pointer moves.
let saves = Promise.resolve(),
  sequence = 0;
export function persist(ctx) {
  const status = $("save-status");
  const seq = ++sequence;
  if (!db) {
    status.textContent = "Storage unavailable";
    return;
  }
  status.textContent = "Saving…";
  const doc = structuredClone(ctx.doc),
    { data, index } = ctx;
  saves = saves
    .then(async () => {
      const tx = db.transaction("draft", "readwrite");
      const old = await tx.store.get("design");
      if (old && old.revision !== revision)
        throw Error(
          "Another tab saved this design. Export a copy before reloading.",
        );
      const next = revision + 1;
      await tx.store.put({ doc, index, revision: next }, "design");
      if (data !== lastData) await tx.store.put(data, "records");
      await tx.done;
      revision = next;
      lastData = data;
      if (sequence === seq) status.textContent = "Saved on device";
    })
    .catch((e) => {
      status.textContent = "Draft not saved";
      $("label-note").textContent = e.message;
      $("label-note").hidden = false;
    });
}
export function saveAs(ctx) {
  modal(
    "Save label",
    input("save-name", "Design name", ctx.doc.name, 'required maxlength="80"') +
      select(
        "save-kind",
        "Destination",
        [
          ["local", "Designs on this device"],
          ["file", "Download editable JSON"],
        ],
        "local",
      ) +
      check("save-data", "Include all records in this copy", false) +
      hint(
        "Templates keep field names. Include records to save the entire project. Exported files are plain text.",
      ),
    "Save",
    async () => {
      const name = $("save-name").value.trim();
      if (!name) throw Error("Enter a name.");
      const doc = { ...ctx.doc, name };
      const file = designFile(doc, ctx.data, $("save-data").checked);
      if ($("save-kind").value === "local") {
        if (!db)
          throw Error(
            "Device storage unavailable. Choose Download editable JSON.",
          );
        if (
          (await db.getKey("templates", name)) &&
          !confirm("Replace saved design “" + name + "”?")
        )
          return false;
        await db.put("templates", file, name);
      } else
        download(
          name + ".label.json",
          new Blob([JSON.stringify(file)], { type: "application/json" }),
        );
      if (name !== ctx.doc.name) ctx.apply(doc, ctx.data, ctx.index);
    },
  );
}
export async function library(ctx) {
  const entries = db ? await db.getAllKeys("templates") : [];
  const built = [
    ["blank", "Blank label", "file-plus"],
    ["inventory", "Inventory", "barcode"],
    ["simple", "Shelf", "tags"],
    ["qr", "Asset tag", "qr-code"],
    ["address", "Address", "rows-3"],
  ];
  modal(
    "Designs",
    '<div class="starter-grid">' +
      built.map(([k, v, i]) => button("start-" + k, v, i, v)).join("") +
      "</div>" +
      hint(
        "Starter designs use your current fields. A blank label clears the sample data. You can undo a change of design.",
      ) +
      "<h3>Saved designs</h3>" +
      (entries.length
        ? entries
            .map(
              (n, i) =>
                '<div class="saved-label">' +
                button("open-saved-" + i, "Open " + n, "tags", n) +
                button("remove-saved-" + i, "Delete " + n, "trash-2") +
                "</div>",
            )
            .join("")
        : hint("Save a design on this device to reuse it here.")) +
      button(
        "open-json",
        "Open label JSON",
        "upload",
        "Open label JSON",
        "class=outlined",
      ),
    null,
  );
  for (const [k] of built)
    $("start-" + k).onclick = () => {
      const data =
        k === "blank" && ctx.data.source === "Sample products"
          ? { headers: [], rows: [[]], source: "Manual entry" }
          : ctx.data;
      ctx.apply(starter(k, data), data, 0);
      $("lab-modal").close();
    };
  const load = (file) => {
    const { doc, data } = readDesign(file, ctx.data);
    ctx.apply(doc, data, 0);
    $("lab-modal").close();
  };
  entries.forEach((n, i) => {
    $("open-saved-" + i).onclick = safe(async () =>
      load(await db.get("templates", n)),
    );
    $("remove-saved-" + i).onclick = safe(async () => {
      if (confirm("Delete the saved copy of “" + n + "”?")) {
        await db.delete("templates", n);
        await library(ctx);
      }
    });
  });
  $("open-json").onclick = () => $("design-file").click();
  $("design-file").onchange = safe(async () => {
    const el = $("design-file"),
      file = el.files[0];
    el.value = "";
    if (!file) return;
    if (file.size > 64 * 1024 * 1024)
      throw Error("Choose a project up to 64 MiB.");
    load(JSON.parse(await file.text()));
  });
}
