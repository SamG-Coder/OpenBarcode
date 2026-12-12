import {
  $,
  button,
  check,
  esc,
  hint,
  input,
  modal,
  paintIcons,
  row,
  safe,
  select,
  worker,
  warn,
} from "./ui.js";
import {
  headersFor,
  starter,
  toData,
  token,
  usedFields,
  rebind,
} from "./model.js";
import { report } from "../stock/model.js";
import { stockList, openCount } from "../stock/store.js";

function preview(headers, rows, editable = false) {
  return (
    '<div class="lab-table"><table><thead><tr>' +
    headers
      .map(
        (h, i) =>
          "<th>" +
          (editable
            ? '<button type="button" data-col="' +
              i +
              '">' +
              esc(h) +
              " ✎</button>"
            : esc(h)) +
          "</th>",
      )
      .join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (r, n) =>
          "<tr>" +
          r
            .map(
              (v, i) =>
                "<td>" +
                (editable
                  ? '<input aria-label="' +
                    esc(headers[i]) +
                    " row " +
                    (n + 1) +
                    '" value="' +
                    esc(v) +
                    '" data-r="' +
                    n +
                    '" data-c="' +
                    i +
                    '">'
                  : esc(v)) +
                "</td>",
            )
            .join("") +
          "</tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}
function strategy(ctx) {
  return select(
    "merge-mode",
    "Label design",
    [
      ["keep", "Keep current design"],
      ["auto", "Build inventory label from fields"],
      ["simple", "Build shelf label"],
      ["qr", "Build QR asset tag"],
      ["address", "Build address label"],
      ["blank", "Start with a blank label"],
    ],
    ctx.data.source === "Sample products" ? "auto" : "keep",
  );
}
function install(ctx, data) {
  const mode = $("merge-mode").value;
  let doc =
    mode === "keep"
      ? ctx.doc
      : starter(mode === "auto" ? "inventory" : mode, data);
  if (mode === "keep") {
    const map = new Map();
    usedFields(doc).forEach((key, n) => {
      const el = $("map-" + n);
      if (!el) return;
      if (el.value === "missing")
        throw Error(
          "Choose a source column for " + key + " or leave the field blank.",
        );
      map.set(key, el.value === "blank" ? "" : data.headers[Number(el.value)]);
    });
    doc = rebind(doc, map);
  }
  ctx.apply(doc, data, 0);
}
export async function importData(ctx, source = "file") {
  const list = await stockList().catch(() => []);
  let active;
  try {
    active = sessionStorage.getItem("label-source");
  } catch {}
  let data,
    version = 0,
    job,
    mode = source;
  modal(
    "Import data",
    '<div class="lab-tabs" id="source-tabs">' +
      button("source-file", "CSV or Excel", "file-spreadsheet", "CSV / Excel") +
      button("source-stock", "Stocktake", "clipboard-check", "Stocktake") +
      button("source-manual", "Manual entry", "pencil", "Manual") +
      "</div>" +
      '<div id="source-box"></div><div id="preview-box"></div>' +
      strategy(ctx) +
      '<div id="mapper"></div>',
    "Use data",
    () => {
      if (mode === "manual") {
        const headers = headersFor(
          $("manual")
            .value.split(/[,\n]/)
            .map((v) => v.trim())
            .filter(Boolean),
        );
        if (!headers.length) throw Error("Enter at least one field name.");
        data = {
          headers,
          rows: [headers.map(() => "")],
          source: "Manual entry",
        };
      }
      if (!data) throw Error("Choose a source with records first.");
      install(ctx, data);
    },
    true,
  );
  $("lab-modal").addEventListener(
    "close",
    () => {
      version++;
      job?.end();
    },
    { once: true },
  );
  function mappings() {
    $("mapper").innerHTML = "";
    if (!data || $("merge-mode").value !== "keep") return;
    const fields = usedFields(ctx.doc);
    if (!fields.length) return;
    $("mapper").innerHTML =
      '<div id="mapping-header"><h3>Match template fields</h3></div><div id="map-list">' +
      fields
        .map((f, i) => {
          const found = data.headers.findIndex(
            (h) => h.toLowerCase() === f.toLowerCase(),
          );
          return select(
            "map-" + i,
            f,
            [
              ["missing", "Choose a column…"],
              ...data.headers.map((h, n) => [n, h]),
              ["blank", "Leave blank"],
            ],
            found >= 0 ? found : "missing",
          );
        })
        .join("") +
      "</div>";
  }
  $("merge-mode").onchange = mappings;
  function show() {
    mappings();
    $("preview-box").innerHTML =
      hint(
        data.rows.length.toLocaleString() +
          " records · " +
          data.headers.length +
          " fields · " +
          data.source,
      ) + preview(data.headers, data.rows.slice(0, 4));
  }
  function refresh(fn) {
    const seq = ++version;
    data = null;
    mappings();
    warn("");
    $("preview-box").innerHTML = hint("Reading records…");
    return fn(seq).catch((e) => {
      if (seq === version) {
        $("preview-box").innerHTML = "";
        warn(e);
      }
    });
  }
  function switchSource(which) {
    version++;
    job?.end();
    data = null;
    mode = which;
    mappings();
    warn("");
    $("preview-box").innerHTML = "";
    for (const n of ["file", "stock", "manual"]) {
      const btn = $("source-" + n);
      btn.setAttribute("aria-pressed", n === which);
      btn.onclick = () => switchSource(n);
    }
    if (mode === "stock") {
      $("source-box").innerHTML = list.length
        ? select(
            "stock-id",
            "Stocktake session",
            list.map((s) => [s.id, s.name + " · " + s.records + " records"]),
            active,
          ) +
          row(
            select(
              "grouping",
              "Use records",
              [
                ["counts", "Grouped counts"],
                ["log", "Individual scan log"],
              ],
              "counts",
            ),
            select(
              "stock-filter",
              "Include",
              [
                ["positive", "Counted stock only"],
                ["all", "Include uncounted stock"],
              ],
              "positive",
            ),
          ) +
          hint(
            "This copies the saved records. Later stocktake changes require another import.",
          )
        : hint(
            "No counts saved in this browser. Start a count in Stocktake first.",
          );
      if (!list.length) return;
      const read = () =>
        refresh(async (seq) => {
          const { session, entries } = await openCount(
            $("stock-id").value,
            false,
          );
          if (seq !== version) return;
          const sheet = report(session, entries, $("grouping").value)[0];
          const qty = sheet.columns.indexOf("Quantity");
          const rows = sheet.rows.filter(
            (r) => $("stock-filter").value === "all" || r[qty] > 0,
          );
          if (!rows.length)
            throw Error("There are no matching items in this count.");
          if (rows.length > 100000)
            throw Error("Import up to 100,000 records.");
          data = {
            headers: sheet.columns,
            rows: rows.map((r) => r.map(String)),
            source: session.name,
          };
          show();
        });
      $("stock-id").onchange =
        $("stock-filter").onchange =
        $("grouping").onchange =
          read;
      read();
    } else if (mode === "manual") {
      $("source-box").innerHTML =
        input(
          "manual",
          "Field names, separated by commas",
          "Product, Barcode, Quantity",
          "required",
        ) + hint("Use the data table to add records and values.");
      $("merge-mode").value = "blank";
    } else {
      $("source-box").innerHTML =
        '<label class="lab-field"><span>Choose a spreadsheet</span><input required type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,.xlsb,.ods,.xlsm" id="data-file"></label><div id="sheet-choice"></div>' +
        check("first-row", "Use the first row for field names", true) +
        hint(
          "Use text cells for identifiers with leading zeroes. Excel formulas use the last saved values. Files stay in this browser.",
        );
      let table;
      function parse() {
        if (!table) return;
        data = null;
        mappings();
        warn("");
        data = toData(
          table,
          $("first-row").checked,
          $("data-file").files[0].name,
        );
        show();
      }
      $("first-row").onchange = safe(parse);
      const read = (reset) =>
        refresh(async (seq) => {
          job?.end();
          table = null;
          const file = $("data-file").files[0];
          if (!file) return;
          if (file.size > 24 * 1024 * 1024)
            throw Error("Choose a file up to 24 MiB.");
          if (reset) $("sheet-choice").innerHTML = "";
          const excel = /\.(xls[xbm]?|ods)$/i.test(file.name);
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (seq !== version) return;
          const first = new TextDecoder()
            .decode(bytes.subarray(0, 4096))
            .split(/\r?\n/)[0];
          const sep =
            $("delimiter")?.value ||
            (first.includes("\t")
              ? "tsv"
              : first.includes(";") && !first.includes(",")
                ? "semicolon"
                : "csv");
          const w = (job = worker());
          try {
            const [names, records] = await w.run(
              {
                op: "read",
                bytes,
                kind: excel ? "excel" : sep,
                sheet: Number($("sheet")?.value || 0),
              },
              [bytes.buffer],
            );
            if (seq !== version) return;
            if (reset) {
              $("sheet-choice").innerHTML = excel
                ? select(
                    "sheet",
                    "Worksheet",
                    names.map((v, i) => [i, v]),
                    0,
                  )
                : select(
                    "delimiter",
                    "Separator",
                    [
                      ["csv", "Comma"],
                      ["semicolon", "Semicolon"],
                      ["tsv", "Tab"],
                    ],
                    sep,
                  );
              $(excel ? "sheet" : "delimiter").onchange = () => read(false);
            }
            table = records;
            parse();
          } finally {
            w.end();
          }
        });
      $("data-file").onchange = () => read(true);
    }
  }
  switchSource(source);
}
export function editField(ctx, index = -1) {
  const data = ctx.data,
    old = data.headers[index],
    adding = index < 0;
  modal(
    adding ? "Add field" : "Edit field",
    input("field-name", "Field name", old || "", 'required maxlength="80"') +
      input(
        "field-value",
        adding ? "Initial value for all rows" : "Value in the current record",
        adding ? "" : data.rows[ctx.index][index],
      ) +
      (adding
        ? check("place-field", "Add this field to the label", true)
        : check("drop-field", "Remove this column from all records", false)),
    adding ? "Add field" : "Apply",
    () => {
      const drop = $("drop-field")?.checked;
      const name = $("field-name").value.trim(),
        v = $("field-value").value;
      const headers = [...data.headers];
      if (drop) headers.splice(index, 1);
      else headers[adding ? headers.length : index] = name;
      if (headersFor(headers).some((h, i) => headers[i] !== h))
        throw Error("Use a unique name without braces.");
      const doc = structuredClone(ctx.doc);
      if (!adding)
        for (const it of doc.items)
          if (it.text?.includes(token(old))) {
            if (drop)
              throw Error(
                "Remove this field from the label before deleting the column.",
              );
            it.text = it.text.replaceAll(token(old), () => token(name));
          }
      const rows = data.rows.map((r, k) =>
        adding
          ? [...r, v]
          : drop
            ? r.filter((_, i) => i !== index)
            : k === ctx.index
              ? r.map((c, i) => (i === index ? v : c))
              : r,
      );
      ctx.apply(
        doc,
        { ...data, headers, rows },
        ctx.index,
        adding && $("place-field").checked ? name : null,
      );
    },
  );
}
export function editRows(ctx) {
  const { headers, rows, source } = ctx.data;
  if (!headers.length) return editField(ctx);
  let current = ctx.index,
    items = rows.slice(),
    offset;
  modal(
    "Data table",
    hint(
      source +
        " · Select a column heading to edit a field. Changes stay in this label project.",
    ) +
      '<div class="lab-row data-buttons">' +
      button("new-row", "Add record", "plus", "Add row") +
      button("clone-row", "Duplicate selected record", "copy", "Copy") +
      button("remove-row", "Delete selected record", "trash-2", "Delete") +
      button("new-column", "Add field", "type", "Field") +
      '</div><div id="grid-view"></div><div class="lab-row grid-paging">' +
      button("prev-rows", "Previous rows", "chevron-left") +
      '<span id="grid-count"></span>' +
      button("more-rows", "More rows", "chevron-right") +
      "</div>",
    "Apply changes",
    () => commit(),
    true,
  );
  function commit() {
    ctx.apply(ctx.doc, { headers, source, rows: items }, current);
  }
  function selectRow(i) {
    current = i;
    $("grid-view")
      .querySelectorAll("tbody tr")
      .forEach((tr, n) => tr.classList.toggle("chosen", n + offset === i));
    $("grid-count").textContent = "Row " + (i + 1) + " of " + items.length;
  }
  function render() {
    offset = Math.floor(current / 10) * 10;
    $("grid-view").innerHTML = preview(
      headers,
      items.slice(offset, offset + 10),
      true,
    );
    $("grid-view")
      .querySelectorAll("input")
      .forEach((el) => {
        const n = offset + Number(el.dataset.r);
        el.onfocus = () => selectRow(n);
        el.oninput = () => {
          items[n] = items[n].slice();
          items[n][Number(el.dataset.c)] = el.value;
        };
      });
    $("grid-view")
      .querySelectorAll("button")
      .forEach(
        (el) =>
          (el.onclick = () => {
            commit();
            editField(ctx, +el.dataset.col);
          }),
      );
    $("prev-rows").disabled = offset === 0;
    $("more-rows").disabled = offset + 10 >= items.length;
    $("remove-row").disabled = items.length === 1;
    $("new-row").disabled = $("clone-row").disabled = items.length >= 100000;
    selectRow(current);
  }
  $("new-column").onclick = () => {
    commit();
    editField(ctx);
  };
  $("new-row").onclick = () => {
    items.push(headers.map(() => ""));
    current = items.length - 1;
    render();
  };
  $("clone-row").onclick = () => {
    items.splice(current + 1, 0, items[current].slice());
    current++;
    render();
  };
  $("remove-row").onclick = () => {
    items.splice(current, 1);
    current = Math.min(current, items.length - 1);
    render();
  };
  $("prev-rows").onclick = () => {
    current = offset - 10;
    render();
  };
  $("more-rows").onclick = () => {
    current = offset + 10;
    render();
  };
  render();
  paintIcons();
}
