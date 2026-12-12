// A layout is snapshotted into a count. Later template edits must never
// change the meaning of historical rows.
export const uid = () => crypto.randomUUID();
export const now = () => new Date().toISOString();
export const formats = ["xlsx", "csv", "tsv", "json"];
export const maxQuantity = 999999999;
export function quantity(n, allowZero = false) {
  if (
    !/^\d+$/.test(String(n)) ||
    Number(n) > maxQuantity ||
    Number(n) < (allowZero ? 0 : 1)
  )
    throw Error(
      "Enter a whole quantity from " +
        (allowZero ? "0" : "1") +
        " to 999,999,999.",
    );
  return Number(n);
}
function text(value, limit = 90) {
  if (typeof value !== "string" || !value.trim() || value.length > limit)
    throw Error("Use a non-empty value up to " + limit + " characters.");
  return value;
}
export function layout(def) {
  if (
    !Array.isArray(def.fields) ||
    !def.fields.length ||
    def.fields.length > 12
  )
    throw Error("Choose 1 to 12 scan fields.");
  const used = new Set([
    "quantity",
    "scans",
    "last scan",
    "scanned at",
    "expected",
    "variance",
    "source",
    "count site",
    "count reference",
    "scanned by",
  ]);
  const fields = def.fields.map((f) => {
    const label = text(f.label, 40).trim();
    if (used.has(label.toLowerCase()))
      throw Error("Use unique field names. “" + label + "” is already in use.");
    used.add(label.toLowerCase());
    return { label, hold: !!f.hold };
  });
  if (fields.every((f) => f.hold))
    throw Error("Leave at least one field that changes between items.");
  const unique = Number.isInteger(def.unique) ? def.unique : -1;
  if (unique !== -1 && (!fields[unique] || fields[unique].hold))
    throw Error("The unique field must change for each item.");
  if (unique !== -1 && def.scanQty)
    throw Error(
      "Unique items always count as one unit. Turn off the quantity scan.",
    );
  return {
    unique,
    id: def.id || uid(),
    name: text(def.name, 65).trim(),
    fields,
    group: def.group !== false,
    scanQty: !!def.scanQty,
    format: formats.includes(def.format) ? def.format : "xlsx",
  };
}
export const presets = [
  layout({ id: "simple", name: "Item count", fields: [{ label: "Barcode" }] }),
  layout({
    id: "bins",
    name: "Location & item",
    fields: [{ label: "Location", hold: true }, { label: "Barcode" }],
  }),
  layout({
    id: "lot",
    name: "Batch & quantity",
    fields: [{ label: "Barcode" }, { label: "Batch" }],
    scanQty: true,
  }),
  layout({
    id: "serial",
    name: "Serial tracking",
    unique: 1,
    fields: [{ label: "Barcode", hold: true }, { label: "Serial number" }],
    group: false,
  }),
];
export function newCount(name, template = presets[0]) {
  return {
    id: uid(),
    name: text(name).trim(),
    layout: layout(template),
    created: now(),
    closed: false,
    revision: 0,
    site: "",
    operator: "",
    reference: "",
    changes: [],
    expected: [],
    units: 0,
    records: 0,
  };
}
export function record(session, values, qty, source, at = now()) {
  if (!Array.isArray(values) || values.length !== session.layout.fields.length)
    throw Error("Complete every scan field.");
  if (!Number.isFinite(new Date(at).valueOf()))
    throw Error("Invalid scan timestamp.");
  if (session.layout.unique >= 0 && Number(qty) !== 1)
    throw Error("A unique item has a quantity of one.");
  return {
    session: session.id,
    id: uid(),
    operator: session.operator || "",
    values: values.map((v) => text(v, 8192)),
    quantity: quantity(qty),
    source: text(source, 120),
    at: new Date(at).toISOString(),
  };
}
export function keyOf(row) {
  return JSON.stringify(row.values);
}
export function counts(entries, expected = []) {
  const groups = new Map();
  for (const row of expected)
    groups.set(keyOf(row), {
      values: row.values,
      quantity: 0,
      scans: 0,
      expected: row.quantity,
    });
  for (const row of entries) {
    const key = keyOf(row);
    const item = groups.get(key) || {
      values: row.values,
      quantity: 0,
      scans: 0,
    };
    item.quantity += row.quantity;
    item.scans++;
    item.at = row.at;
    item.lastId = row.id;
    groups.set(key, item);
  }
  return [...groups.values()];
}
export function parseExpected(rows, template) {
  if (rows.length < 2)
    throw Error("Include a header and at least one expected count.");
  const headers = rows[0].map((c) => c.trim().toLowerCase());
  const labels = [...template.fields.map((f) => f.label), "Expected"];
  const indexes = labels.map((label) => {
    const i = headers.indexOf(label.toLowerCase());
    if (i < 0 || headers.lastIndexOf(label.toLowerCase()) !== i)
      throw Error("Include exactly one column named “" + label + "”.");
    return i;
  });
  const seen = new Set();
  return rows.slice(1).map((r, n) => {
    try {
      const values = indexes.slice(0, -1).map((i) => text(r[i], 8192));
      const key = JSON.stringify(values);
      if (seen.has(key)) throw Error("Duplicate item in expected counts.");
      seen.add(key);
      return { values, quantity: quantity(r[indexes.at(-1)].trim(), true) };
    } catch (err) {
      throw Error("Row " + (n + 2) + " — " + err.message);
    }
  });
}
export function report(session, entries, first = "counts") {
  const labels = session.layout.fields.map((f) => f.label);
  const reconcile = session.expected.length > 0;
  const grouped = counts(entries, session.expected);
  const totals = {
    name: "Counts",
    columns: [
      ...labels,
      "Quantity",
      ...(reconcile ? ["Expected", "Variance"] : []),
      "Scans",
      "Last scan",
    ],
    rows: grouped.map((r) => [
      ...r.values,
      r.quantity,
      ...(reconcile ? [r.expected ?? 0, r.quantity - (r.expected ?? 0)] : []),
      r.scans,
      r.at ?? "",
    ]),
  };
  const log = {
    name: "Scan log",
    columns: [...labels, "Quantity", "Scanned at", "Source"],
    rows: entries.map((r) => [...r.values, r.quantity, r.at, r.source]),
  };
  // Include context at the end, keeping the scan columns in their saved order.
  for (const [k, title] of [
    ["site", "Count site"],
    ["reference", "Count reference"],
  ]) {
    if (!session[k]) continue;
    for (const sheet of [totals, log]) {
      sheet.columns.push(title);
      sheet.rows.forEach((row) => row.push(session[k]));
    }
  }
  if (session.operator || entries.some((r) => r.operator)) {
    log.columns.push("Scanned by");
    log.rows.forEach((row, i) => row.push(entries[i].operator || ""));
  }
  const summary = {
    name: "Summary",
    columns: ["Stocktake", "Value"],
    rows: [
      ["Session", session.name],
      ["Site", session.site || ""],
      ["Reference", session.reference || ""],
      ["Operator", session.operator || ""],
      ["Layout", session.layout.name],
      ["Started", session.created],
      ["Exported", now()],
      ["Status", session.closed ? "Completed" : "In progress"],
      ["Units", entries.reduce((n, r) => n + r.quantity, 0)],
      ["Scans", entries.length],
      ["Groups counted", grouped.filter((r) => r.scans).length],
      ...(reconcile
        ? [
            [
              "Expected units",
              session.expected.reduce((v, r) => v + r.quantity, 0),
            ],
            [
              "Groups with variance",
              grouped.filter((g) => g.quantity !== (g.expected ?? 0)).length,
            ],
          ]
        : []),
    ],
  };
  const history = {
    name: "Changes",
    columns: ["Time", "Action", "Operator", "Record time", "Before", "After"],
    rows: session.changes || [],
  };
  const sheets = [totals, log, summary, history];
  const index = first === "changes" ? 3 : first === "log" ? 1 : 0;
  return [sheets[index], ...sheets.filter((_, i) => i !== index)];
}
export const maxBackupScans = 100_000;
export function backup(session, entries) {
  // Restore assigns new IndexedDB keys and uses array order for the sequence.
  // Omit those local keys and avoid repeating the session ID on every scan.
  return {
    type: "openbarcode-stocktake",
    version: 1,
    session,
    entries: entries.map(({ operator, values, quantity, source, at }) => ({
      operator,
      values,
      quantity,
      source,
      at,
    })),
  };
}
export function restore(payload) {
  if (
    payload?.type !== "openbarcode-stocktake" ||
    payload.version !== 1 ||
    !Array.isArray(payload.entries) ||
    payload.entries.length > maxBackupScans
  )
    throw Error(
      "Choose an OpenBarcode stocktake backup with up to 100,000 scans.",
    );
  const data = payload.session;
  const session = newCount(data.name, { ...data.layout, id: uid() });
  for (const key of ["site", "reference", "operator"])
    session[key] = data[key] ? text(data[key], 90) : "";
  session.changes = (data.changes || []).map((r) => {
    if (
      !Array.isArray(r) ||
      r.length !== 6 ||
      r.some((v) => typeof v !== "string" || v.length > 32000)
    )
      throw Error("Invalid change history.");
    return r;
  });
  session.closed = !!data.closed;
  session.created = new Date(data.created).toISOString();
  if (data.expected?.length) {
    session.expected = parseExpected(
      [
        [...session.layout.fields.map((f) => f.label), "Expected"],
        ...data.expected.map((r) => [...r.values, String(r.quantity)]),
      ],
      session.layout,
    );
  }
  const unique = new Set();
  const entries = payload.entries.map((r) => {
    const item = record(session, r.values, r.quantity, r.source, r.at);
    item.operator = r.operator ? text(r.operator, 90) : "";
    if (session.layout.unique >= 0) {
      const key = item.values[session.layout.unique];
      if (unique.has(key))
        throw Error("The backup contains duplicate serials.");
      unique.add(key);
    }
    return item;
  });
  return { session, entries };
}
