export const sizes = [
  ["Shelf", 40, 25],
  ["Product", 50, 30],
  ["Product", 60, 40],
  ["Inventory", 75, 50],
  ["Warehouse", 100, 50],
  ["Carton", 100, 75],
  ["Shipping", 100, 150],
  ["Shipping 4 × 6 in", 101.6, 152.4],
  ["Thermal 2 × 1 in", 50.8, 25.4],
  ["Thermal 3 × 2 in", 76.2, 50.8],
  ["Thermal 4 × 2 in", 101.6, 50.8],
  ["Square", 25, 25],
  ["Square", 50, 50],
  ["Address", 89, 28],
  ["A6", 105, 148],
  ["A5", 148, 210],
  ["A4", 210, 297],
  ["A4 · 21 per sheet", 63.5, 38.1, "a21"],
  ["A4 · 14 per sheet", 99.06, 38.1, "a14"],
  ["Letter · 30 per sheet", 66.675, 25.4, "l30"],
  ["Letter · 10 per sheet", 101.6, 50.8, "l10"],
];
export const samples = {
  source: "Sample products",
  headers: ["Product", "Barcode", "Location", "Category", "Quantity"],
  rows: [
    ["Studio Headphones", "000049812308", "A-12", "Audio equipment", "2"],
    ["USB-C Dock", "000049812315", "C-04", "Accessories", "4"],
    ["Mechanical Keyboard", "000049812322", "B-08", "Peripherals", "1"],
  ],
};
export const id = () => crypto.randomUUID();
export const round = (x) => Math.round(x * 1000) / 1000;
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export function item(kind, x, y, w, h, props = {}) {
  return { id: id(), kind, x, y, w, h, rotation: 0, ink: "#111827", ...props };
}
export const text = (value, x, y, w, h, size = 12, extra = {}) =>
  item("text", x, y, w, h, {
    text: value,
    font: "Inter",
    size,
    bold: false,
    align: "left",
    ...extra,
  });
export const code = (value, x, y, w, h, format = "code128") =>
  item("barcode", x, y, w, h, {
    text: value,
    format,
    margin: format === "qrcode" ? 4 : 10,
  });
export const token = (h) => "{{" + h + "}}";
export function fieldFor(headers) {
  return (
    headers.find((h) =>
      /^barcode$|^bar code$|^sku$|^gtin$|^ean|^upc|^item code$|^serial number$|^product code$|^asset id$/i.test(
        h,
      ),
    ) || headers[0]
  );
}
export function bind(pattern, headers, row) {
  return pattern.replace(/\{\{([^{}]+)\}\}/g, (_, key) => {
    const i = headers.indexOf(key);
    if (i < 0)
      throw Error(
        "Missing field “" + key + "”. Choose a field or import matching data.",
      );
    return row[i] ?? "";
  });
}
export function usedFields(doc) {
  return [
    ...new Set(
      doc.items.flatMap((it) =>
        [...(it.text || "").matchAll(/\{\{([^{}]+)\}\}/g)].map((m) => m[1]),
      ),
    ),
  ];
}
export function rebind(doc, mapping) {
  const next = structuredClone(doc);
  for (const it of next.items)
    if (it.text)
      it.text = it.text.replace(/\{\{([^{}]+)\}\}/g, (match, key) =>
        mapping.has(key)
          ? mapping.get(key)
            ? token(mapping.get(key))
            : ""
          : match,
      );
  return next;
}
export function starter(mode, data) {
  const hs = data.headers,
    bar = fieldFor(hs);
  const field = (regex) => hs.find((h) => regex.test(h));
  const heading =
    field(/product|description|name|title|item/i) ||
    hs.find(
      (h) =>
        h !== bar &&
        !/quantity|count|scans|last scan|expected|variance|location|batch|category|source|scanned/i.test(
          h,
        ),
    ) ||
    bar;
  const loc = field(/location|bin|shelf|aisle/i);
  const category = field(/category|brand|department|batch|type|count site/i);
  const label = bar ? token(bar) : "000123456789";
  const txt = heading ? token(heading) : "Product name";
  const doc = {
    name: "Inventory label",
    w: 75,
    h: 50,
    bg: "#ffffff",
    items: [],
    paper: "roll",
  };
  if (mode === "blank") return { ...doc, name: "Untitled label" };
  if (mode === "qr")
    return {
      ...doc,
      name: "Asset tag",
      w: 60,
      h: 30,
      items: [
        code(label, 1, 1, 28, 28, "qrcode"),
        text("ASSET ID", 30, 4, 27, 4, 8, { bold: true }),
        text(label, 30, 9, 27, 6, 11, { bold: true }),
        item("line", 30, 17, 26, 0.4),
        text(txt, 30, 19, 27, 7, 9),
      ],
    };
  if (mode === "address")
    return {
      ...doc,
      name: "Address label",
      w: 99.06,
      h: 38.1,
      paper: "a14",
      items: (hs.length
        ? hs.slice(0, 5).map(token)
        : ["Name", "Street", "City", "Postcode"]
      ).map((v, i) =>
        text(v, 5, 3 + i * 6.3, 89, 6, i ? 11 : 13, { bold: !i }),
      ),
    };
  if (mode === "simple")
    return {
      ...doc,
      name: "Shelf label",
      w: 50,
      h: 30,
      items: [
        text(txt, 3, 2, 44, 6, 12, { bold: true, align: "center" }),
        code(label, 1, 8.5, 48, 14),
        text(label, 2, 23, 46, 5, 9, { align: "center", font: "monospace" }),
      ],
    };
  return {
    ...doc,
    items: [
      item("rect", 4, 4, 1.35, 5, { ink: "#5741dc" }),
      text(
        category && category !== heading ? token(category) : "INVENTORY",
        7.4,
        4,
        46,
        5,
        9,
        { bold: true, upper: true },
      ),
      item("rect", 56, 3, 15, 7, { ink: "#172038", radius: 1.2 }),
      text(loc ? token(loc) : "STOCK", 56.8, 3.15, 13.4, 6.7, 10, {
        align: "center",
        bold: true,
        ink: "#ffffff",
      }),
      text(txt, 4, 11, 67, 9, 21, { bold: true }),
      item("line", 4, 22, 67, 0.28, { ink: "#b7bfcd" }),
      code(label, 1.3, 24, 72.4, 16.2),
      text(label, 3, 41, 69, 5.8, 12, { align: "center", font: "monospace" }),
    ],
  };
}
export function fit(it, doc) {
  it.w = round(clamp(it.w, 0.1, doc.w));
  it.h = round(clamp(it.h, 0.1, doc.h));
  it.x = round(clamp(it.x, 0, doc.w - it.w));
  it.y = round(clamp(it.y, 0, doc.h - it.h));
  return it;
}
export function resize(doc, w, h) {
  const a = w / doc.w,
    b = h / doc.h;
  doc.w = w;
  doc.h = h;
  doc.paper = "roll";
  delete doc.media;
  for (const it of doc.items) {
    it.x *= a;
    it.w *= a;
    it.y *= b;
    it.h *= b;
    if (it.size) it.size = round(clamp(it.size * Math.min(a, b), 1, 500));
    fit(it, doc);
  }
}
export function headersFor(headers) {
  if (headers.length > 128) throw Error("Use up to 128 columns.");
  const used = new Set();
  return headers.map((v, i) => {
    const base =
      String(v ?? "")
        .trim()
        .replace(/[{}\r\n]/g, " ")
        .trim()
        .slice(0, 80) || "Field " + (i + 1);
    let name = base,
      n = 2;
    while (used.has(name.toLowerCase())) name = base + " " + n++;
    used.add(name.toLowerCase());
    return name;
  });
}
export function toData(table, first, source) {
  const entries = table.filter((r) => r.some((c) => String(c).trim().length));
  if (!entries.length)
    throw Error("This sheet is empty. Choose another worksheet.");
  const width = entries.reduce((w, r) => Math.max(w, r.length), 0);
  const names = first ? entries.shift() : [];
  const headers = headersFor(Array.from({ length: width }, (_, i) => names[i]));
  const rows = entries.map((r) => headers.map((_, i) => String(r[i] ?? "")));
  return {
    headers,
    rows: rows.length ? rows : [headers.map(() => "")],
    source,
  };
}
export const fonts = [
  "Inter",
  "Manrope",
  "Arial",
  "Georgia",
  "Verdana",
  "Courier New",
  "monospace",
];
export function checkDoc(d) {
  const color = (c) => /^#[a-f\d]{6}$/i.test(c);
  if (
    !d ||
    !Array.isArray(d.items) ||
    d.items.length > 250 ||
    typeof d.name !== "string" ||
    ![d.w, d.h].every((x) => Number.isFinite(x) && x >= 5 && x <= 500) ||
    !color(d.bg)
  )
    throw Error("Invalid label design.");
  for (const i of d.items) {
    if (
      !i ||
      !["barcode", "text", "image", "line", "rect", "ellipse"].includes(
        i.kind,
      ) ||
      ![i.x, i.y, i.w, i.h].every(Number.isFinite) ||
      !color(i.ink) ||
      ![0, 90, 180, 270].includes(i.rotation) ||
      (i.kind === "image" &&
        !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(
          i.src,
        )) ||
      (i.kind === "text" &&
        (!fonts.includes(i.font) ||
          !Number.isFinite(i.size) ||
          i.size < 1 ||
          i.size > 500)) ||
      (["text", "barcode"].includes(i.kind) && typeof i.text !== "string") ||
      (i.kind === "barcode" &&
        (!Number.isInteger(i.margin) ||
          i.margin < 0 ||
          i.margin > 32 ||
          typeof i.format !== "string"))
    )
      throw Error("Invalid object in the label design.");
    i.id = id();
    fit(i, d);
  }
  return d;
}
export const designFile = (doc, data, include) => ({
  type: "openbarcode-label",
  version: 1,
  doc,
  fields: data.headers,
  ...(include ? { data } : {}),
});
export function readDesign(o, data) {
  if (o?.type !== "openbarcode-label" || o.version !== 1)
    throw Error("Choose an OpenBarcode label JSON file.");
  const doc = checkDoc(o.doc);
  if (o.data) {
    const { headers, source, rows } = o.data;
    if (
      !Array.isArray(headers) ||
      headers.length > 128 ||
      !Array.isArray(rows) ||
      !rows.length ||
      rows.length > 100000 ||
      !rows.every(
        (r) =>
          Array.isArray(r) &&
          r.length === headers.length &&
          r.every((c) => typeof c === "string"),
      )
    )
      throw Error("Invalid label data.");
    data = { headers: headersFor(headers), rows, source: String(source) };
  } else if (Array.isArray(o.fields)) {
    const fields = headersFor([...new Set([...o.fields, ...usedFields(doc)])]);
    if (
      !data.headers.length ||
      (data.source === "Sample products" &&
        fields.some((f) => !data.headers.includes(f)))
    ) {
      data = {
        headers: fields,
        rows: [fields.map(() => "")],
        source: "Manual entry",
      };
    } else {
      const extra = fields.filter((f) => !data.headers.includes(f));
      if (extra.length && extra.length + data.headers.length <= 128)
        data = {
          ...data,
          headers: [...data.headers, ...extra],
          rows: data.rows.map((r) => [...r, ...extra.map(() => "")]),
        };
    }
  }
  return { doc, data };
}
