import type { Meta, Sink } from "./transfer";
/* eslint-disable @typescript-eslint/no-explicit-any */
const store = (mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest) =>
  new Promise<any>((ok, no) => {
    const open = indexedDB.open("shakedrop", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("k");
    open.onerror = () => no(open.error);
    open.onsuccess = () => { const r = run(open.result.transaction("k", mode).objectStore("k")); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); };
  });
const preview = (url: string, m: Meta) => (/^image\/(png|jpe?g|gif|webp)$/.test(m.type) ? url : undefined);
export const canPick = () => "showDirectoryPicker" in window;
export async function folder(ask: boolean): Promise<any> {
  let dir = await store("readonly", (s) => s.get("dir")).catch(() => null);
  if (dir && (await dir.queryPermission({ mode: "readwrite" })) === "granted") return dir;
  if (!ask) return null;
  if (dir && (await dir.requestPermission({ mode: "readwrite" })) === "granted") return dir;
  const root = await (window as any).showDirectoryPicker({ mode: "readwrite", startIn: "downloads" });
  dir = await root.getDirectoryHandle("ShakeDrop", { create: true });
  await store("readwrite", (s) => s.put(dir, "dir"));
  return dir;
}
export async function openSink(meta: Meta): Promise<Sink> {
  const name = meta.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").replace(/^\.+|[. ]+$/g, "") || "file";
  const dir = await folder(false);
  if (!dir) {
    const parts: ArrayBuffer[] = [];
    return {
      write: async (b) => { parts.push(b); },
      abort: async () => { parts.length = 0; },
      close: async () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(parts, { type: meta.type })); a.download = name; a.click(); return preview(a.href, meta); },
    };
  }
  const dot = name.lastIndexOf("."), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
  let free = name;
  for (let i = 1; await dir.getFileHandle(free).then(() => true, () => false); i++) free = `${stem} (${i})${ext}`;
  const handle = await dir.getFileHandle(free, { create: true }), out = await handle.createWritable();
  return { write: (b) => out.write(b), close: async () => { await out.close(); if (preview("x", meta)) return URL.createObjectURL(await handle.getFile()); }, abort: async () => { await out.abort(); await dir.removeEntry(free); } };
}
