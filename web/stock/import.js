import { get, field, info, input, modal, safe, option } from "./ui.js";
import { download, tables, importFile } from "./files.js";
import { parseExpected } from "./model.js";

export function importData(session, type, expected, restore) {
  const labels = [...session.layout.fields.map((f) => f.label), "Expected"];
  modal(
    "Import stocktake data",
    field(
      "Import type",
      '<select id="import-type">' +
        (session.closed
          ? ""
          : option("expected", "Expected stock (.csv)", type === "expected")) +
        option("backup", "Restore a session (.json)", type === "backup") +
        "</select>",
    ) +
      '<div id="import-help"></div>' +
      field("Choose file", input("import-file", "", 'type="file"')),
    "Import",
    async () => {
      const contents = await importFile(get("import-file").files[0]);
      if (get("import-type").value === "backup")
        return restore(JSON.parse(contents));
      const rows = parseExpected(
        await tables("parse", contents),
        session.layout,
      );
      modal(
        "Import expected stock?",
        info(
          rows.length +
            " groups · " +
            rows.reduce((n, r) => n + r.quantity, 0).toLocaleString() +
            " expected units. " +
            (session.expected.length
              ? "This replaces the previous list. "
              : "") +
            "Recorded scans will stay in this session.",
        ),
        "Apply list",
        () => expected(rows),
      );
      return false;
    },
  );
  function help() {
    const plan = get("import-type").value === "expected";
    get("import-file").accept = plan ? ".csv" : ".json";
    get("import-file").value = "";
    get("import-help").innerHTML = plan
      ? info(
          "Use one row per group with these column headers — " +
            labels.join(", ") +
            ". Use exact barcode text and whole quantities. Items outside the list have an expected quantity of zero.",
        ) +
        '<button type="button" class="link" id="get-template">Download CSV template</button>'
      : info(
          "Choose an OpenBarcode JSON backup to restore a separate session. Existing sessions stay intact.",
        );
    if (plan)
      get("get-template").onclick = safe(async () =>
        download(
          "Expected stock",
          "csv",
          await tables("csv", [
            { name: "Expected", columns: labels, rows: [] },
          ]),
        ),
      );
  }
  get("import-type").onchange = help;
  help();
}
