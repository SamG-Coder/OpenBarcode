import init, {
  formats,
  write,
  scan,
  read_stl,
  camera_frame,
} from "./openbarcode.js";
const ready = init();
self.onmessage = async ({ data: { id, op, args } }) => {
  try {
    await ready;
    let value;
    switch (op) {
      case "formats":
        value = JSON.parse(formats());
        break;
      case "write":
        value = write(...args);
        break;
      case "scan":
        value = JSON.parse(scan(...args));
        break;
      case "camera":
        value = JSON.parse(camera_frame(...args));
        break;
      case "mesh":
        value = JSON.parse(read_stl(...args));
        break;
      default:
        throw Error("Unsupported operation.");
    }
    postMessage(
      { id, value },
      value instanceof Uint8Array ? [value.buffer] : [],
    );
  } catch (error) {
    postMessage({
      id,
      error: error.message || String(error),
      trap: error instanceof WebAssembly.RuntimeError,
    });
  }
};
