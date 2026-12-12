import { $, warn } from "./ui.js";
import { clamp, fit, round } from "./model.js";
import { prepare, paint } from "./render.js";

export function bounds(items) {
  const x = Math.min(...items.map((i) => i.x)),
    y = Math.min(...items.map((i) => i.y));
  return {
    x,
    y,
    w: Math.max(...items.map((i) => i.x + i.w)) - x,
    h: Math.max(...items.map((i) => i.y + i.h)) - y,
  };
}
function snap(delta, start, length, max, step, enabled) {
  const d = enabled ? Math.round((delta + start) / step) * step - start : delta;
  return round(clamp(d, -start, max - length - start));
}
export function surface(ctx) {
  const art = $("art"),
    plane = $("plane"),
    space = $("space"),
    paper = $("paper"),
    overlay = $("objects");
  let scale = 1,
    zoom = 1,
    last = 0,
    resources = [],
    dirty = 0,
    drag,
    frame;
  function layout() {
    const d = ctx.doc,
      pad = plane.clientWidth < 500 ? 44 : 86;
    scale =
      Math.max(
        0.05,
        Math.min(
          (plane.clientWidth - pad) / d.w,
          (plane.clientHeight - pad) / d.h,
        ),
      ) * zoom;
    const w = scale * d.w,
      h = scale * d.h;
    space.style.width = Math.max(plane.clientWidth, w + pad) + "px";
    space.style.height = Math.max(plane.clientHeight, h + pad) + "px";
    paper.style.width = w + "px";
    paper.style.height = h + "px";
    const density = Math.min(devicePixelRatio || 1, 2, 4096 / Math.max(w, h));
    const width = Math.max(1, Math.round(w * density)),
      height = Math.max(1, Math.round(h * density));
    if (art.width !== width || art.height !== height) {
      art.width = width;
      art.height = height;
    }
    $("zoom-fit").textContent = Math.round(zoom * 100) + "%";
    $("zoom-fit").setAttribute(
      "aria-label",
      $("zoom-fit").textContent + " · Fit to workspace",
    );
    draw();
  }
  function box(node, i) {
    Object.assign(node.style, {
      left: i.x * scale + "px",
      top: i.y * scale + "px",
      width: i.w * scale + "px",
      height: i.h * scale + "px",
    });
  }
  function draw() {
    const d = ctx.doc;
    paint(art, d, resources);
    overlay.classList.toggle("show-grid", ctx.grid);
    const stride = Math.max(
      ctx.step * scale,
      ctx.step * scale * Math.ceil(8 / (ctx.step * scale)),
    );
    overlay.style.backgroundSize = stride + "px " + stride + "px";
    let n = 0;
    const selected = ctx.chosen().filter((i) => !i.hidden);
    for (const i of selected) {
      let div = overlay.children[n++];
      if (!div) {
        div = document.createElement("div");
        overlay.append(div);
      }
      div.className = "selection" + (i.locked ? " frozen" : "");
      box(div, i);
      const resize = selected.length === 1 && !i.locked;
      if (resize && !div.firstChild)
        div.innerHTML = ["nw", "ne", "se", "sw"]
          .map(
            (dir) =>
              '<span class="grip ' + dir + '" data-grip="' + dir + '"></span>',
          )
          .join("");
      if (!resize) div.replaceChildren();
    }
    while (overlay.children.length > n) overlay.lastChild.remove();
  }
  async function refresh() {
    const ticket = ++last;
    const ready = await prepare(ctx.doc, ctx.data, ctx.index);
    if (ticket !== last) return;
    resources = ready;
    const error = ready.find((r) => r.error);
    warn(error?.error || "");
    layout();
  }
  function setZoom(v) {
    zoom = clamp(v, 0.4, 4);
    layout();
    plane.scrollLeft = (plane.scrollWidth - plane.clientWidth) / 2;
    plane.scrollTop = (plane.scrollHeight - plane.clientHeight) / 2;
  }
  function point(e) {
    const r = paper.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  }
  function hit(e) {
    const { x, y } = point(e);
    return ctx.doc.items.findLast(
      (i) =>
        !i.hidden &&
        !i.locked &&
        i.x <= x &&
        i.y <= y &&
        i.x + i.w >= x &&
        i.y + i.h >= y,
    );
  }
  const touches = new Map();
  let pinch;
  paper.onpointerdown = (e) => {
    if (e.button !== 0) return;
    paper.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, e);
    if (touches.size === 2) {
      if (drag && dirty) ctx.commit(drag.before);
      drag = null;
      pinch = { z: zoom, d: distance() };
      return;
    }
    const dir = e.target.dataset.grip;
    if (!dir) {
      const it = hit(e);
      if (!it) {
        ctx.select([]);
        return;
      }
      if (e.shiftKey || ctx.multi) {
        ctx.select([it.id], true);
        return;
      }
      if (!ctx.selected.has(it.id)) ctx.select([it.id]);
    }
    const items = ctx.chosen().filter((i) => !i.locked && !i.hidden);
    if (!items.length) return;
    dirty = 0;
    drag = {
      pointer: e.pointerId,
      dir,
      origin: point(e),
      before: ctx.snapshot(),
      items,
      initial: items.map((i) => ({ ...i })),
      bounds: bounds(items),
    };
  };
  function distance() {
    const [a, b] = touches.values();
    return Math.max(
      1,
      Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY),
    );
  }
  paper.onpointermove = (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, e);
    if (pinch && touches.size === 2) {
      setZoom((pinch.z * distance()) / pinch.d);
      return;
    }
    if (!drag) {
      paper.style.cursor = e.target.dataset.grip
        ? ""
        : hit(e)
          ? "move"
          : "default";
      return;
    }
    if (drag.pointer !== e.pointerId) return;
    const { origin, items, initial, bounds: b, dir } = drag;
    const { x, y } = point(e);
    let dx = x - origin.x,
      dy = y - origin.y;
    if (!dirty && Math.hypot(dx, dy) * scale < 2) return;
    dirty = 1;
    const { doc: d, step } = ctx,
      magnet = ctx.snap && !e.altKey;
    if (dir) {
      const fixed = (n, min, max) =>
        round(clamp(magnet ? Math.round(n / step) * step : n, min, max));
      const t = items[0],
        right = b.x + b.w,
        bottom = b.y + b.h;
      const left = dir.endsWith("w"),
        top = dir.startsWith("n");
      t.x = left ? fixed(b.x + dx, 0, right - 0.2) : b.x;
      t.y = top ? fixed(b.y + dy, 0, bottom - 0.2) : b.y;
      t.w = left ? right - t.x : fixed(right + dx, b.x + 0.2, d.w) - b.x;
      t.h = top ? bottom - t.y : fixed(bottom + dy, b.y + 0.2, d.h) - b.y;
      fit(t, d);
    } else {
      dx = snap(dx, b.x, b.w, d.w, step, magnet);
      dy = snap(dy, b.y, b.h, d.h, step, magnet);
      items.forEach((i, n) => {
        i.x = round(initial[n].x + dx);
        i.y = round(initial[n].y + dy);
      });
    }
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        draw();
        if (items.length === 1)
          for (const k of ["x", "y", "w", "h"])
            if ($("prop-" + k)) $("prop-" + k).value = ctx.display(items[0][k]);
      });
  };
  function finish(e) {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (!drag || drag.pointer !== e.pointerId) return;
    if (dirty) ctx.commit(drag.before);
    drag = null;
    dirty = 0;
  }
  paper.onpointerup = paper.onpointercancel = finish;
  paper.ondblclick = () => {
    $("prop-text")?.focus();
    $("prop-text")?.select();
  };
  plane.onpointerdown = (e) => {
    if (!paper.contains(e.target)) ctx.select([]);
  };
  plane.addEventListener(
    "wheel",
    (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      setZoom(zoom * Math.exp(-e.deltaY * 0.002));
    },
    { passive: false },
  );
  plane.ondragover = (e) => e.preventDefault();
  plane.ondrop = (e) => {
    e.preventDefault();
    const field = e.dataTransfer.getData("application/x-label-field");
    if (field && ctx.data.headers.includes(field))
      ctx.insert("field", field, point(e));
    else if (e.dataTransfer.files[0]) ctx.photo(e.dataTransfer.files[0]);
  };
  new ResizeObserver(layout).observe(plane);
  document.fonts.ready.then(draw);
  return { refresh, draw, zoom: (delta) => setZoom(delta ? zoom + delta : 1) };
}
