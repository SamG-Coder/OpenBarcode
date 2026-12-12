import {
  createIcons,
  SquarePlus,
  ScanLine,
  LayoutGrid,
  Moon,
  Sun,
  ArrowUpRight,
  ShieldCheck,
  FileText,
  RotateCcw,
  SlidersHorizontal,
  ChevronDown,
  Minus,
  Plus,
  Maximize2,
  Download,
  Copy,
  ScanBarcode,
  Upload,
  Camera,
  ArrowRight,
  Search,
  Cpu,
  X,
  Check,
  Grid2x2,
  Box,
  Layers,
} from "lucide";
import { call, write } from "./engine.js";
import { stop } from "./scan.js";
const icons = {
  SquarePlus,
  ScanLine,
  LayoutGrid,
  Moon,
  Sun,
  ArrowUpRight,
  ShieldCheck,
  FileText,
  RotateCcw,
  SlidersHorizontal,
  ChevronDown,
  Minus,
  Plus,
  Maximize2,
  Download,
  Copy,
  ScanBarcode,
  Upload,
  Camera,
  ArrowRight,
  Search,
  Cpu,
  X,
  Check,
  Grid2x2,
  Box,
  Layers,
};
const get = (id) => document.getElementById(id);
const data = get("data"),
  img = get("symbol"),
  output = get("output"),
  scale = get("scale"),
  save = get("download"),
  copy = get("copy");
const types = { png: "image/png", svg: "image/svg+xml", stl: "model/stl" };
const rgb = (hex) => hex.match(/[0-9a-f]{2}/gi).map((v) => parseInt(v, 16));
const url = (bytes, type) =>
  URL.createObjectURL(new Blob([bytes], { type: types[type] }));
let formats = [],
  selected,
  margin = 4,
  version = 0,
  oldUrl,
  timer,
  noticeTimer;
const shortcuts = [
  "qrcode",
  "code128",
  "ean13",
  "datamatrix",
  "pdf417",
  "azteccode",
];
const find = (id) => formats.find((f) => f.id === id);
const fixedPalette = () =>
  ["rgbqr", "ultracode", "appclip"].includes(selected.id);
function toast(text) {
  get("toast").textContent = text;
  get("toast").hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (get("toast").hidden = true), 3200);
}
function options() {
  return {
    scale: +scale.value,
    margin,
    height: +get("height").value,
    ecc: get("ecc").value,
    foreground: fixedPalette() ? [0, 0, 0] : rgb(get("fg").value),
    background: fixedPalette() ? [255, 255, 255] : rgb(get("bg").value),
  };
}
function guide() {
  const hints = [];
  const { foreground, background } = options();
  const light = ([r, g, b]) => (299 * r + 587 * g + 114 * b) / 1000;
  if (light(background) - light(foreground) < 105)
    hints.push("Use a darker foreground for more reliable scans.");
  if (selected.id === "rgbqr")
    hints.push(
      "Experimental RGB layout. Each line is a separate QR payload. Use OpenBarcode to read all three.",
    );
  if (output.value === "STL")
    hints.push(
      "Raised STL · 1.6 mm base, 0.8 mm relief. Module pitch is 1 mm, or 0.5 mm above 256 modules. For camera scans, print the raised faces in a darker color.",
    );
  if (!selected.scan)
    hints.push(
      "Generation available. Full optical reading is unverified for this format.",
    );
  get("advice").textContent = hints.join(" ");
  get("advice").hidden = !hints.length;
}
function refresh() {
  if (!selected) return;
  const token = ++version;
  clearTimeout(timer);
  get("counter").textContent = Array.from(data.value).length + " characters";
  get("margin").textContent = margin + " module" + (margin === 1 ? "" : "s");
  get("less").disabled = margin === 0;
  get("more").disabled = margin === 32;
  get("scale-val").textContent = scale.value + " px";
  scale.style.setProperty(
    "--pos",
    ((+scale.value - +scale.min) / (+scale.max - +scale.min)) * 100 + "%",
  );
  save.disabled = copy.disabled = get("zoom").disabled = true;
  guide();
  get("example").hidden = data.value === selected.sample;
  const model = output.value === "STL";
  for (const key of ["fg", "bg", "fgtext", "bgtext"])
    get(key).disabled = fixedPalette() || model;
  scale.disabled = model || selected.id === "appclip";
  scale.parentElement.querySelector(".scale").hidden = scale.hidden =
    scale.disabled;
  get("margin").parentElement.parentElement.hidden = selected.id === "appclip";
  get("relief").hidden = true;
  if (model) get("frame").hidden = true;
  timer = setTimeout(async () => {
    let next;
    try {
      const opts = options();
      if (model) {
        get("message").textContent = "Preparing relief…";
        get("message").hidden = false;
        const bytes = await write(selected.id, data.value, opts, "stl");
        if (token !== version) return;
        try {
          const { show } = await import("./relief.js");
          if (token !== version) return;
          get("relief").hidden = false;
          const size = show(get("relief"), bytes);
          get("dimensions").textContent =
            size + "　·　Drag to rotate　·　Scroll to zoom";
          get("message").hidden = true;
          save.disabled = false;
          return;
        } catch {
          get("relief").hidden = true;
          toast("3D preview unavailable. Showing the flat design.");
        }
      }
      const bytes = await write(selected.id, data.value, opts, "svg");
      if (token !== version) return;
      next = url(bytes, "svg");
      const probe = new Image();
      probe.src = next;
      await probe.decode();
      if (token !== version) {
        URL.revokeObjectURL(next);
        return;
      }
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      oldUrl = next;
      img.src = next;
      img.style.width =
        Math.min(
          430,
          ((window.innerWidth <= 760
            ? 230
            : window.innerHeight <= 850
              ? 238
              : 282) *
            probe.naturalWidth) /
            probe.naturalHeight,
        ) + "px";
      const dimension =
        output.value === "STL"
          ? Math.round(probe.naturalWidth / opts.scale) +
            " × " +
            Math.round(probe.naturalHeight / opts.scale) +
            " mm"
          : probe.naturalWidth + " × " + probe.naturalHeight + " px";
      get("dimensions").textContent = selected.name + "　·　" + dimension;
      get("frame").hidden = false;
      get("message").hidden = true;
      save.disabled = copy.disabled = get("zoom").disabled = false;
    } catch (e) {
      if (next) URL.revokeObjectURL(next);
      if (token !== version) return;
      get("message").textContent = e.message;
      get("frame").hidden = true;
      get("message").hidden = false;
      get("dimensions").textContent = selected.name;
    }
  }, 45);
}
function select(id, reset = false) {
  if (!find(id)) return;
  const previous = selected;
  selected = find(id);
  const linear = selected.group.startsWith("1D");
  const qr = ["qrcode", "rgbqr"].includes(id);
  const custom = !shortcuts.includes(id);
  for (const button of document.querySelectorAll(".preset")) {
    const active = button.dataset.id === (custom ? "all" : id);
    button.setAttribute("aria-pressed", String(active));
    if (active && innerWidth <= 760)
      get("presets").scrollLeft = button.offsetLeft - 20;
  }
  if (
    reset ||
    !previous ||
    data.value === previous.sample ||
    !data.value ||
    id === "rgbqr" ||
    previous.id === "rgbqr"
  )
    data.value = selected.sample;
  data.placeholder = selected.sample;
  get("example").hidden = false;
  get("data-label").textContent =
    id === "rgbqr"
      ? "Three lines of text"
      : id === "qrcode"
        ? "Text or URL"
        : selected.name + " data";
  get("correction").hidden = !qr;
  get("barheight").hidden = !linear;
  for (const key of ["fg", "bg", "fgtext", "bgtext"])
    get(key).disabled = fixedPalette();
  get("stl").disabled = get("stl").hidden = !selected.relief;
  if (reset || (!selected.relief && output.value === "STL"))
    output.value = "PNG";
  if (reset) {
    for (const [key, value] of [
      ["fg", "#000000"],
      ["bg", "#ffffff"],
    ]) {
      get(key).value = value;
      get(key + "text").value = value.toUpperCase();
    }
    get("ecc").value = "M";
    get("height").value = "48";
  }
  scale.min = id === "maxicode" ? "2" : "1";
  if (reset || previous?.id !== id) {
    margin = linear ? 10 : 4;
    scale.value = linear ? 6 : qr ? 16 : 8;
  }
  refresh();
}
function buildShortcuts() {
  get("presets").replaceChildren(
    ...[...shortcuts, "all"].map((id) => {
      const b = document.createElement("button");
      b.className = "preset";
      b.dataset.id = id;
      b.innerHTML = '<span class="tick"><i data-lucide="check"></i></span>';
      if (id === "all") {
        b.insertAdjacentHTML("beforeend", '<i data-lucide="grid-2x2"></i>');
        b.append("All formats");
        b.onclick = () => (location.hash = "formats");
      } else {
        const f = find(id),
          symbol = new Image();
        symbol.alt = "";
        const samples = {
          qrcode: "ABC",
          code128: "A12",
          ean13: "5901234123457",
          pdf417: "ABC",
          azteccode: "1234567890",
          datamatrix: "1234567890",
        };
        write(id, samples[id], { margin: 0, height: 44, scale: 3 }, "svg").then(
          (bytes) => {
            // Remove only the white background for a theme-aware silhouette.
            const shape = document.createElement("span");
            shape.className = "shortcut-shape";
            const svg = new TextDecoder().decode(bytes);
            const artwork = (
              id === "pdf417"
                ? svg.replace("<svg ", '<svg preserveAspectRatio="none" ')
                : svg
            ).replace(/<rect [^>]*fill="#[fF]{6}"[^>]*\/>/, "");
            shape.style.maskImage =
              "url(" + url(new TextEncoder().encode(artwork), "svg") + ")";
            symbol.replaceWith(shape);
          },
        );
        b.append(symbol, f.name);
        b.onclick = () => {
          select(id);
          updateLink();
        };
      }
      return b;
    }),
  );
  createIcons({ icons });
}
function renderLibrary() {
  const words = get("search").value.toLowerCase().trim().split(/\s+/);
  const category = get("category").value,
    support = get("support").value;
  const visible = formats.filter(
    (f) =>
      (!category || f.group === category) &&
      (!support || f[support]) &&
      words.every((w) =>
        (
          f.name +
          " " +
          f.id +
          " " +
          f.group +
          (f.relief ? " 3d stl raised" : "") +
          (f.id === "rgbqr" ? " 3d layered colour color" : "")
        )
          .toLowerCase()
          .includes(w),
      ),
  );
  get("format-count").textContent =
    visible.length +
    " of " +
    formats.length +
    " formats · Image reading is tested on clean samples. Camera results depend on lighting and alignment.";
  get("library").replaceChildren(
    ...visible.map((f) => {
      const b = document.createElement("button");
      b.className = "format";
      const label = document.createElement("strong"),
        group = document.createElement("small"),
        flags = document.createElement("div");
      label.textContent = f.name;
      group.textContent = f.group;
      flags.className = "flags";
      for (const text of [
        "Generate",
        f.scan && "Read",
        f.relief && "3D STL",
      ].filter(Boolean)) {
        const tag = document.createElement("span");
        tag.textContent = text;
        flags.append(tag);
      }
      b.append(label, group, flags);
      b.onclick = () => {
        location.hash =
          "generate/" +
          f.id +
          (get("support").value === "relief" ? "/stl" : "");
      };
      return b;
    }),
  );
}
// Link only to formats and output modes. Never put barcode content in URLs.
function updateLink() {
  history.replaceState(
    null,
    "",
    "#generate/" + selected.id + "/" + output.value.toLowerCase(),
  );
}
function route() {
  const names = {
    generate: "Barcode generator",
    scan: "Barcode scanner",
    formats: "Barcode formats",
  };
  const [hash, id, requested] = location.hash.slice(1).split("/");
  const page = Object.hasOwn(names, hash) ? hash : "generate";
  if (page === "generate" && find(id)) {
    select(id);
    const format = Object.hasOwn(types, requested) ? requested : "png";
    output.value =
      format === "stl" && !selected.relief ? "PNG" : format.toUpperCase();
    refresh();
  }
  get("title").textContent = names[page];
  for (const id of Object.keys(names)) get(id).hidden = id !== page;
  document.querySelectorAll("nav a").forEach((a) => {
    if (a.hash === "#" + page) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  if (page !== "scan") stop();
  if (page === "formats") renderLibrary();
  window.scrollTo(0, 0);
}
function bind() {
  get("reset").onclick = () => {
    select(selected.id, true);
    updateLink();
  };
  get("example").onclick = () => {
    data.value = selected.sample;
    refresh();
  };
  for (const id of ["data", "scale", "height", "ecc"])
    get(id).oninput = refresh;
  output.oninput = () => {
    refresh();
    updateLink();
  };
  for (const key of ["fg", "bg"]) {
    const picker = get(key),
      input = get(key + "text");
    picker.oninput = () => {
      input.value = picker.value.toUpperCase();
      refresh();
    };
    input.oninput = () => {
      if (/^#?[0-9a-f]{6}$/i.test(input.value)) {
        picker.value = "#" + input.value.slice(-6);
        refresh();
      }
    };
    input.onblur = () => (input.value = picker.value.toUpperCase());
  }
  get("more").onclick = () => {
    margin++;
    refresh();
  };
  get("less").onclick = () => {
    margin--;
    refresh();
  };
  get("zoom").onclick = () => {
    get("large").src = img.src;
    get("expanded").showModal();
  };
  get("close").onclick = () => get("expanded").close();
  get("expanded").onclick = (e) => {
    if (e.target === get("expanded")) get("expanded").close();
  };
  for (const id of ["search", "support", "category"])
    get(id).oninput = renderLibrary;
  save.onclick = async () => {
    try {
      const type = output.value.toLowerCase(),
        id = selected.id;
      const bytes = await write(id, data.value, options(), type);
      const a = document.createElement("a");
      a.href = url(bytes, type);
      a.download = "openbarcode-" + id + "." + type;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch (e) {
      toast(e.message);
    }
  };
  copy.onclick = async () => {
    try {
      if (!navigator.clipboard?.write || !window.ClipboardItem)
        throw Error("Clipboard unavailable. Download a PNG instead.");
      const blob = write(selected.id, data.value, options(), "png").then(
        (bytes) => new Blob([bytes], { type: "image/png" }),
      );
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": blob }),
      ]);
      toast("PNG copied to clipboard");
    } catch (e) {
      toast(e.message);
    }
  };
  window.addEventListener("hashchange", route);
}
get("theme").onclick = () => {
  const dark = document.documentElement.classList.toggle("dark");
  try {
    localStorage.setItem("theme", dark ? "dark" : "light");
  } catch {}
};
try {
  document.documentElement.classList.toggle(
    "dark",
    localStorage.getItem("theme") === "dark",
  );
} catch {}
createIcons({ icons });
try {
  formats = await call("formats");
  const groups = [...new Set(formats.map((f) => f.group))];
  for (const g of groups.sort()) get("category").add(new Option(g, g));
  buildShortcuts();
  bind();
  select("qrcode", true);
  route();
} catch (e) {
  get("failure").hidden = false;
  get("failure").textContent = e.message;
  get("message").textContent = "Could not start the engine.";
}
