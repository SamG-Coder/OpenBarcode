import init, { label_data, LabelPdf } from "./tables.js";
const ready = init();
let pdf;
self.onmessage = async ({ data: m }) => {
  try {
    await ready;
    if (m.op === "read") {
      postMessage({ value: JSON.parse(label_data(m.bytes, m.kind, m.sheet)) });
    } else if (m.op === "add") {
      pdf ??= new LabelPdf();
      pdf.add(m.w, m.h, new Uint8Array(m.pixels), m.copies);
      postMessage({ value: true });
    } else if (m.op === "finish") {
      const bytes = pdf.finish(JSON.stringify(m.layout));
      postMessage({ value: bytes }, [bytes.buffer]);
    }
  } catch (err) {
    postMessage({ error: err?.message || String(err) });
  }
};
