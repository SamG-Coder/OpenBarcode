import {
  createIcons,
  SquarePlus,
  ScanLine,
  LayoutGrid,
  ClipboardCheck,
  Tags,
  Moon,
  Sun,
  Cpu,
  Box,
  Layers,
  ArrowUpRight,
  FolderOpen,
  FileInput,
  Save,
  Printer,
  X,
  Undo2,
  Redo2,
  Copy,
  Trash2,
  Lock,
  Unlock,
  Grid3x3,
  Magnet,
  ZoomIn,
  ZoomOut,
  Maximize,
  Type,
  Barcode,
  QrCode,
  ImagePlus,
  Shapes,
  Minus,
  Plus,
  Database,
  Table2,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Pencil,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Settings2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Bold,
  Italic,
  RotateCw,
  RectangleHorizontal,
  RectangleVertical,
  FileSpreadsheet,
  FileDown,
  Download,
  Upload,
  FolderPlus,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  ArrowDownToLine,
  AlignHorizontalJustifyCenter,
  AlignVerticalJustifyCenter,
  Rows3,
  Columns3,
  Check,
  Menu,
  Files,
  FilePlus,
  GripVertical,
  Hand,
  Move,
  ScanBarcode,
  CaseUpper,
  Square,
  Circle,
  SlidersHorizontal,
} from "lucide";
const icons = {
  SquarePlus,
  ScanLine,
  LayoutGrid,
  ClipboardCheck,
  Tags,
  Moon,
  Sun,
  Cpu,
  Box,
  Layers,
  ArrowUpRight,
  FolderOpen,
  FileInput,
  Save,
  Printer,
  X,
  Undo2,
  Redo2,
  Copy,
  Trash2,
  Lock,
  Unlock,
  Grid3x3,
  Magnet,
  ZoomIn,
  ZoomOut,
  Maximize,
  Type,
  Barcode,
  QrCode,
  ImagePlus,
  Shapes,
  Minus,
  Plus,
  Database,
  Table2,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Pencil,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Settings2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Bold,
  Italic,
  RotateCw,
  RectangleHorizontal,
  RectangleVertical,
  FileSpreadsheet,
  FileDown,
  Download,
  Upload,
  FolderPlus,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  ArrowDownToLine,
  AlignHorizontalJustifyCenter,
  AlignVerticalJustifyCenter,
  Rows3,
  Columns3,
  Check,
  Menu,
  Files,
  FilePlus,
  GripVertical,
  Hand,
  Move,
  ScanBarcode,
  CaseUpper,
  Square,
  Circle,
  SlidersHorizontal,
};
export const paintIcons = () => createIcons({ icons });
export const $ = (id) => document.getElementById(id);
export const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
export const icon = (n) => '<i data-lucide="' + n + '"></i>';
export const button = (id, title, i, label = "", attrs = "") =>
  '<button type="button" ' +
  (id ? 'id="' + id + '" ' : "") +
  'title="' +
  esc(title) +
  '" aria-label="' +
  esc(title) +
  '" ' +
  attrs +
  ">" +
  (i ? icon(i) : "") +
  esc(label) +
  "</button>";
export const pressed = (on) => ' aria-pressed="' + !!on + '"';
export const field = (label, content) =>
  '<label class="lab-field"><span>' +
  esc(label) +
  "</span>" +
  content +
  "</label>";
export const input = (id, label, value, attrs = "") =>
  field(
    label,
    '<input id="' + id + '" value="' + esc(value) + '" ' + attrs + ">",
  );
export const number = (id, label, value, min, max, step = "any") =>
  input(
    id,
    label,
    value,
    'type="number" required step="' +
      step +
      '" min="' +
      min +
      '" max="' +
      max +
      '"',
  );
export const opt = (val, label, cur) =>
  '<option value="' +
  esc(val) +
  '"' +
  (String(val) === String(cur) ? " selected" : "") +
  ">" +
  esc(label) +
  "</option>";
export const select = (id, label, options, cur) =>
  field(
    label,
    '<select id="' +
      id +
      '">' +
      options
        .map((v) => (Array.isArray(v) ? opt(v[0], v[1], cur) : opt(v, v, cur)))
        .join("") +
      "</select>",
  );
export const check = (id, label, on) =>
  '<label class="lab-check"><input type="checkbox" id="' +
  id +
  '" ' +
  (on ? "checked" : "") +
  ">" +
  esc(label) +
  "</label>";
export const row = (...fields) =>
  '<div class="lab-row">' + fields.join("") + "</div>";
export const hint = (s) => '<p class="lab-hint">' + esc(s) + "</p>";
export function warn(err) {
  const box = $("lab-modal").open ? $("modal-error") : $("label-note");
  box.hidden = !err;
  box.textContent = err?.message || err || "";
}
export const safe =
  (fn) =>
  async (...args) => {
    try {
      return await fn(...args);
    } catch (e) {
      warn(e);
    }
  };
export function modal(title, html, action, submit, wide = false) {
  const dialog = $("lab-modal");
  dialog.classList.toggle("lab-wide", wide);
  $("modal-name").textContent = title;
  $("modal-body").innerHTML = html;
  $("modal-error").hidden = true;
  $("lab-confirm").textContent = action || "";
  $("lab-confirm").disabled = false;
  $("modal-actions").hidden = !action;
  $("lab-form").onsubmit = safe(async (e) => {
    e.preventDefault();
    if (!action || $("lab-confirm").disabled) return;
    $("lab-confirm").disabled = true;
    try {
      warn("");
      if ((await submit()) !== false) dialog.close();
    } finally {
      $("lab-confirm").disabled = false;
    }
  });
  paintIcons();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
export function download(name, blob) {
  const a = document.createElement("a");
  a.download = name.replace(/[\\/:*?"<>|\x00-\x1F]/g, "-");
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export function worker() {
  const w = new Worker(new URL("./print-worker.js", import.meta.url), {
    type: "module",
  });
  let rejectActive;
  return {
    run: (message, buffers = []) =>
      new Promise((resolve, reject) => {
        rejectActive = reject;
        w.onmessage = ({ data }) => {
          if (data.error) reject(Error(data.error));
          else resolve(data.value);
        };
        w.onerror = () =>
          reject(
            Error(
              "The label engine could not finish. Check the file or use a smaller range.",
            ),
          );
        w.postMessage(message, buffers);
      }),
    end() {
      w.terminate();
      rejectActive?.(Error("Cancelled."));
    },
  };
}
$("lab-cancel").onclick = $("lab-close").onclick = () => $("lab-modal").close();
$("theme").onclick = () => {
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
paintIcons();
