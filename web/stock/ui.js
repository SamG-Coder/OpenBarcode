import {
  createIcons,
  History,
  Plus,
  Download,
  ChevronDown,
  ClipboardList,
  Pencil,
  Package,
  Boxes,
  ScanLine,
  CheckCheck,
  ScanBarcode,
  SlidersHorizontal,
  X,
  Barcode,
  ArrowRight,
  Minus,
  Camera,
  ImageUp,
  Undo2,
  Upload,
  Search,
  PackageOpen,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Check,
  Trash2,
  ArrowUp,
  ArrowDown,
  Copy,
  LockKeyhole,
  SquarePlus,
  LayoutGrid,
  Moon,
  Sun,
  ArrowUpRight,
  Cpu,
  Box,
  Layers,
  Tags,
  ClipboardCheck,
  RotateCcw,
  FileInput,
} from "lucide";
const icons = {
  History,
  Plus,
  Download,
  ChevronDown,
  ClipboardList,
  Pencil,
  Package,
  Boxes,
  ScanLine,
  CheckCheck,
  ScanBarcode,
  SlidersHorizontal,
  X,
  Barcode,
  ArrowRight,
  Minus,
  Camera,
  ImageUp,
  Undo2,
  Upload,
  Search,
  PackageOpen,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Check,
  Trash2,
  ArrowUp,
  ArrowDown,
  Copy,
  LockKeyhole,
  SquarePlus,
  LayoutGrid,
  Moon,
  Sun,
  ArrowUpRight,
  Cpu,
  Box,
  Layers,
  Tags,
  ClipboardCheck,
  RotateCcw,
  FileInput,
};
export const paint = () => createIcons({ icons });
export const get = (id) => document.getElementById(id);
export const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
export const icon = (name) => '<i data-lucide="' + name + '"></i>';
export const btn = (name, label, attrs = "") =>
  '<button type="button" class="icon" aria-label="' +
  esc(label) +
  '" title="' +
  esc(label) +
  '" ' +
  attrs +
  ">" +
  icon(name) +
  "</button>";
export const field = (label, html) =>
  '<label class="field">' + esc(label) + html + "</label>";
export const input = (id, value = "", attrs = "") =>
  '<input id="' +
  id +
  '" class="plain-input" autocomplete="off" value="' +
  esc(value) +
  '" required ' +
  attrs +
  ">";
export const option = (value, label, selected) =>
  '<option value="' +
  esc(value) +
  '" ' +
  (selected ? "selected" : "") +
  ">" +
  esc(label) +
  "</option>";
export const info = (s) => '<p class="info">' + esc(s) + "</p>";
export const formatNames = {
  xlsx: "Excel workbook (.xlsx)",
  csv: "Comma-separated (.csv)",
  tsv: "Tab-separated (.tsv)",
  json: "JSON backup (.json)",
};
export function exportOptions(current) {
  return field(
    "File type",
    '<select id="file-kind">' +
      Object.entries(formatNames)
        .map(([v, label]) => option(v, label, v === current))
        .join("") +
      "</select>",
  );
}
const popup = get("popup");
export function warn(error) {
  const box = get(popup.open ? "popup-error" : "stock-error");
  box.textContent = error?.message || String(error);
  box.hidden = false;
}
export function safe(fn) {
  return async (...args) => {
    try {
      await fn(...args);
    } catch (e) {
      warn(e);
    }
  };
}
export function modal(title, html, action, save) {
  document.dispatchEvent(new Event("stop-scanning"));
  get("popup-title").textContent = title;
  get("popup-content").innerHTML = html;
  get("popup-error").hidden = true;
  get("confirm").textContent = action || "";
  get("confirm").disabled = false;
  get("confirm").parentElement.hidden = !action;
  get("popup-form").onsubmit = async (event) => {
    event.preventDefault();
    if (!save || get("confirm").disabled) return;
    get("popup-error").hidden = true;
    get("confirm").disabled = true;
    try {
      const result = await save();
      if (result !== false) popup.close();
    } catch (e) {
      warn(e);
    } finally {
      get("confirm").disabled = false;
    }
  };
  paint();
  if (!popup.open) popup.showModal();
  popup.scrollTop = 0;
}
get("cancel").onclick = get("dismiss").onclick = () => popup.close();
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
paint();
