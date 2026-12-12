import { counts, keyOf } from "./model.js";
import { get, esc, btn, paint, safe } from "./ui.js";

const pageSize = 40;
const clock = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
const cell = (label, number = false, extra = "") =>
  '<td title="' +
  esc(label) +
  '" class="' +
  (number ? "number " : "") +
  extra +
  '">' +
  esc(label) +
  "</td>";
// Keep the running total for each key. Rebuild only after edits or imports.
export function ledger(edit, review) {
  let groups,
    session,
    entries,
    tab,
    page = 0,
    variance = false;
  function rebuild(data, reset = false) {
    ({ session, entries } = data);
    groups = new Map(
      counts(entries, session.expected).map((g) => [keyOf(g), g]),
    );
    if (reset) {
      tab = session.layout.group ? "counts" : "log";
      page = 0;
      variance = false;
      get("filter").value = "";
    }
    render();
  }
  function append(row) {
    const key = keyOf(row),
      group = groups.get(key) || { values: row.values, quantity: 0, scans: 0 };
    group.quantity += row.quantity;
    group.scans++;
    group.at = row.at;
    group.lastId = row.id;
    groups.delete(key);
    groups.set(key, group);
    page = 0;
    render();
  }
  function render() {
    const totals = tab === "counts",
      reconcile = !!session.expected.length;
    const diff = totals && reconcile;
    const filter = get("filter").value.trim().toLowerCase();
    const positive = [...groups.values()];
    const deltas = diff
      ? positive.filter((r) => r.quantity !== (r.expected ?? 0))
      : [];
    get("units").textContent = session.units.toLocaleString();
    get("records").textContent = entries.length.toLocaleString();
    get("groups").textContent = (
      reconcile ? positive.filter((r) => r.scans).length : groups.size
    ).toLocaleString();
    get("undo").disabled = !entries.length || session.closed;
    get("export").disabled = !(entries.length || reconcile);
    get("comparison").hidden = !diff;
    get("diff").hidden = !diff;
    get("diff").setAttribute("aria-pressed", String(variance));
    if (diff) {
      get("comparison").innerHTML =
        "<span>" +
        deltas.length +
        " groups with differences · " +
        session.expected.reduce((n, r) => n + r.quantity, 0).toLocaleString() +
        " expected units</span>" +
        (session.closed
          ? ""
          : '<button class="link" id="remove-plan">Remove list</button>');
      if (!session.closed) get("remove-plan").onclick = review;
    }
    document
      .querySelectorAll("[data-tab]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", String(tab === b.dataset.tab)),
      );
    let rows = totals ? (diff && variance ? deltas : positive) : entries;
    if (filter)
      rows = rows.filter((r) =>
        r.values.some((v) => v.toLowerCase().includes(filter)),
      );
    page = Math.max(0, Math.min(page, Math.ceil(rows.length / pageSize) - 1));
    const end = rows.length - page * pageSize,
      start = Math.max(0, end - pageSize);
    const visible = rows.slice(start, end).reverse();
    const header = [
      ...session.layout.fields.map((f) => f.label),
      "Quantity",
      ...(diff ? ["Expected", "Variance"] : []),
      ...(totals ? ["Scans", "Last scan"] : ["Time", "Source"]),
    ];
    const table = get("ledger");
    table.tHead.innerHTML =
      "<tr>" +
      header
        .map(
          (s, i) =>
            '<th scope="col" class="' +
            (i >= session.layout.fields.length &&
            i < header.length - (totals ? 1 : 2)
              ? "number"
              : "") +
            '">' +
            esc(s) +
            "</th>",
        )
        .join("") +
      '<th aria-label="Actions"></th></tr>';
    table.tBodies[0].innerHTML = visible
      .map((row, i) => {
        const change = row.quantity - (row.expected ?? 0);
        const at = row.at ? clock.format(new Date(row.at)) : "—";
        const menu = totals
          ? btn("search", "Review group", 'data-index="' + i + '"')
          : btn("pencil", "Edit record", 'data-index="' + i + '"');
        return (
          "<tr>" +
          row.values.map((v) => cell(v)).join("") +
          cell(row.quantity, true) +
          (diff
            ? cell(row.expected ?? 0, true) +
              cell(
                change > 0 ? "+" + change : change,
                true,
                change ? "danger" : "success",
              )
            : "") +
          (totals
            ? cell(row.scans, true) + cell(at)
            : cell(at) + cell(row.source)) +
          "<td>" +
          (!totals && session.closed ? "" : menu) +
          "</td></tr>"
        );
      })
      .join("");
    table
      .querySelectorAll("button")
      .forEach(
        (b) =>
          (b.onclick = safe(() => edit(visible[+b.dataset.index], totals))),
      );
    get("pages").hidden = !rows.length;
    get("prev").disabled = page === 0;
    get("next").disabled = start === 0;
    get("range").textContent =
      rows.length -
      end +
      1 +
      "–" +
      (rows.length - start) +
      " of " +
      rows.length +
      (totals ? " groups" : " records");
    get("empty").hidden = !!rows.length;
    const hasScope = !!filter || (diff && variance);
    get("empty-title").textContent = hasScope
      ? "No matching records"
      : "Ready for your first scan";
    get("empty-copy").textContent = hasScope
      ? "Change the search or filters to see more items."
      : session.closed
        ? "This session has no scans."
        : "Scan an item to start counting, or import expected quantities to check for differences.";
    get("expected").hidden = hasScope || session.closed || reconcile;
    paint();
  }
  get("prev").onclick = () => {
    page--;
    render();
  };
  get("next").onclick = () => {
    page++;
    render();
  };
  get("diff").onclick = () => {
    variance = !variance;
    page = 0;
    render();
  };
  get("filter").oninput = () => {
    page = 0;
    render();
  };
  document.querySelectorAll("[data-tab]").forEach(
    (b) =>
      (b.onclick = () => {
        tab = b.dataset.tab;
        page = 0;
        render();
      }),
  );
  return { rebuild, append, view: () => tab };
}
