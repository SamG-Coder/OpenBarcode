let worker,
  sequence = 0;
const pending = new Map();
function reset(message) {
  worker?.terminate();
  worker = null;
  for (const request of pending.values()) request.reject(new Error(message));
  pending.clear();
}
function start() {
  const w = new Worker(new URL("./worker.js", import.meta.url), {
    type: "module",
  });
  w.onerror = () =>
    reset("Cannot load the barcode engine. Refresh to try again.");
  w.onmessage = ({ data: { id, value, error, trap } }) => {
    if (trap) {
      reset("Could not process this input. Check its format and try again.");
      return;
    }
    const request = pending.get(id);
    pending.delete(id);
    if (error) request.reject(new Error(error));
    else request.resolve(value);
  };
  return w;
}
export function call(op, args = [], transfer = []) {
  worker ??= start();
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, op, args }, transfer);
  });
}
export function write(id, data, options, output) {
  return call("write", [id, data, JSON.stringify(options), output]);
}
