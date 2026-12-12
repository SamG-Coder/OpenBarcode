import init, { export_tables, read_csv } from "./tables.js";
const ready = init();
self.onmessage = async ({ data: { kind, payload } }) => {
  try {
    await ready;
    if (kind === "parse") postMessage({ data: JSON.parse(read_csv(payload)) });
    else {
      const bytes = export_tables(JSON.stringify(payload), kind);
      postMessage({ data: bytes }, [bytes.buffer]);
    }
  } catch (err) {
    postMessage({ error: String(err?.message || err) });
  }
};
