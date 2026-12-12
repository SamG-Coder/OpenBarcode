export function tables(kind, payload) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./table-worker.js", import.meta.url), {
      type: "module",
    });
    worker.onerror = () => {
      worker.terminate();
      reject(Error("Could not load the file engine. Refresh and try again."));
    };
    worker.onmessage = ({ data: { data, error } }) => {
      worker.terminate();
      if (error) reject(Error(error));
      else resolve(data);
    };
    worker.postMessage({ kind, payload });
  });
}
export const maxImportBytes = 32 * 1024 * 1024;
export function jsonFile(data) {
  return new Blob([JSON.stringify(data)], { type: "application/json" });
}
export function download(title, kind, data) {
  const types = {
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    csv: "text/csv;charset=utf-8",
    tsv: "text/tab-separated-values;charset=utf-8",
  };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    data instanceof Blob
      ? data
      : kind === "json"
        ? jsonFile(data)
        : new Blob([data], { type: types[kind] }),
  );
  a.download =
    title.replace(/[\\/:*?"<>|\x00-\x1F]/g, "-").slice(0, 120) + "." + kind;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export async function importFile(file) {
  if (!file) throw Error("Choose a file to import.");
  if (file.size > maxImportBytes)
    throw Error("Choose a file of 32 MiB or less.");
  return file.text();
}
