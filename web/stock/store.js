import { openDB } from "idb";
import { newCount, now } from "./model.js";
const connect = () =>
  openDB("openbarcode-stocktake", 2, {
    upgrade(db, version) {
      db.createObjectStore("history");
      if (version >= 1) return;
      db.createObjectStore("sessions", { keyPath: "id" });
      db.createObjectStore("layouts", { keyPath: "id" });
      db.createObjectStore("rows", { keyPath: "id" }).createIndex(
        "session",
        "session",
      );
      db.createObjectStore("expected");
      db.createObjectStore("prefs");
    },
  });
let db;
export async function start() {
  db = await connect();
  const recent = await db.get("prefs", "active");
  const list = await sessions();
  if (!list.length)
    return create(
      newCount(
        "Stocktake · " +
          new Date().toLocaleDateString(undefined, {
            day: "numeric",
            month: "short",
            year: "numeric",
          }),
      ),
    );
  return openCount(list.find((item) => item.id === recent)?.id || list[0].id);
}
export async function sessions() {
  return (await db.getAll("sessions")).sort((a, b) =>
    b.updated.localeCompare(a.updated),
  );
}
export function layouts() {
  return db.getAll("layouts");
}
export function saveLayout(template) {
  return db.put("layouts", template);
}
export function removeLayout(id) {
  return db.delete("layouts", id);
}
export async function stockList() {
  db ??= await connect();
  return sessions();
}
export async function openCount(id, activate = true) {
  db ??= await connect();
  const tx = db.transaction(
    ["history", "sessions", "rows", "expected", "prefs"],
    "readwrite",
  );
  const session = await tx.objectStore("sessions").get(id);
  if (!session)
    throw Error("This session was removed. Reopen the sessions list.");
  const entries = await tx.objectStore("rows").index("session").getAll(id);
  session.changes = (await tx.objectStore("history").get(id)) || [];
  session.expected = (await tx.objectStore("expected").get(id)) || [];
  if (activate) await tx.objectStore("prefs").put(id, "active");
  await tx.done;
  return { session, entries: entries.sort((a, b) => a.seq - b.seq) };
}
export async function create(session, entries = []) {
  const tx = db.transaction(
    ["history", "sessions", "rows", "expected", "prefs"],
    "readwrite",
  );
  const { expected, changes, ...meta } = session;
  tx.objectStore("history").put(changes, session.id);
  meta.records = entries.length;
  meta.units = entries.reduce((a, r) => a + r.quantity, 0);
  meta.revision = entries.length + 1;
  meta.updated = now();
  tx.objectStore("sessions").add(meta);
  tx.objectStore("expected").put(expected, session.id);
  tx.objectStore("prefs").put(session.id, "active");
  entries.forEach((row, i) => {
    row.seq = i;
    tx.objectStore("rows").add(row);
  });
  await tx.done;
  return { session: { ...meta, expected, changes }, entries };
}
// Compare the revision inside the same transaction as the row change.
// A second tab must never silently overwrite a newer count.
export async function change(
  session,
  { update = {}, write, previous, remove = false },
) {
  const tx = db.transaction(
    ["history", "sessions", "rows", "expected"],
    "readwrite",
  );
  const store = tx.objectStore("sessions");
  const meta = await store.get(session.id);
  if (!meta || meta.revision !== session.revision)
    throw Error(
      "Another tab changed this stocktake. Reload before scanning again.",
    );
  if (remove) {
    const ids = await tx
      .objectStore("rows")
      .index("session")
      .getAllKeys(session.id);
    for (const key of ids) tx.objectStore("rows").delete(key);
    tx.objectStore("history").delete(session.id);
    tx.objectStore("expected").delete(session.id);
    store.delete(session.id);
  } else {
    if ((write || previous) && meta.closed)
      throw Error("Reopen this session before editing it.");
    const { expected, ...fields } = update;
    if (expected) tx.objectStore("expected").put(expected, session.id);
    const description = (row) =>
      row ? [...row.values, row.quantity].join(" · ").slice(0, 32000) : "";
    const action = previous
      ? write
        ? "Edited"
        : "Removed"
      : write?.source === "Manual"
        ? "Manual addition"
        : Object.hasOwn(fields, "closed")
          ? fields.closed
            ? "Finished"
            : "Reopened"
          : null;
    if (action) {
      const entry = [
        now(),
        action,
        session.operator || "",
        previous?.at || write?.at || "",
        description(previous),
        description(write),
      ];
      update.changes = [...(session.changes || []), entry];
      tx.objectStore("history").put(update.changes, session.id);
    }
    Object.assign(meta, fields);
    meta.revision++;
    meta.updated = now();
    if (previous) {
      tx.objectStore("rows").delete(previous.id);
      meta.units -= previous.quantity;
      meta.records--;
    }
    if (write) {
      write.seq = previous?.seq ?? meta.revision;
      tx.objectStore("rows").put(write);
      meta.units += write.quantity;
      meta.records++;
    }
    store.put(meta);
  }
  await tx.done;
  if (!remove) Object.assign(session, meta, update);
}
