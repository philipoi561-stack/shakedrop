// Writes incoming files to private disk storage (OPFS), so nothing large is held in memory.
let dir, handle, key, at = 0;
const KEEP = 24 * 3600 * 1000;
async function open({ name, size }) {
  const root = await navigator.storage.getDirectory();
  dir = await root.getDirectoryHandle("incoming", { create: true });
  for await (const [n, h] of dir.entries())
    if (n !== name && Date.now() - (await h.getFile()).lastModified > KEEP) await dir.removeEntry(n).catch(() => {});
  const file = await dir.getFileHandle(name, { create: true });
  // Exclusive lock: a second tab cannot write into the same partial file.
  handle = await file.createSyncAccessHandle().catch(() => { throw new Error("This file is already being received in another tab."); });
  key = name; at = handle.getSize();
  if (at > size) { handle.truncate(0); at = 0; }
  const { quota, usage } = await navigator.storage.estimate();
  if (quota && size - at > quota - usage) {
    handle.close();
    if (!at) await dir.removeEntry(name);
    throw new Error(`Not enough space. This file needs ${Math.ceil((size - at) / 1e6)} MB; the browser allows ${Math.floor((quota - usage) / 1e6)} MB.`);
  }
  return at;
}
const ops = {
  open,
  read: ({ from, length }) => { const b = new Uint8Array(length); if (handle.read(b, { at: from }) !== length) throw new Error("Couldn’t read the partial file."); return b.buffer; },
  write: ({ data }) => { const n = handle.write(new Uint8Array(data), { at }); if (n !== data.byteLength) throw new Error("Storage is full."); at += n; },
  close: () => { handle.flush(); handle.close(); },
  abort: async () => { handle.close(); await dir.removeEntry(key); },
};
let queue = Promise.resolve();
onmessage = ({ data: m }) => {
  queue = queue.then(async () => {
    try {
      const v = await ops[m.op](m);
      postMessage({ id: m.id, v }, v instanceof ArrayBuffer ? [v] : []);
    } catch (e) {
      postMessage({ id: m.id, error: e.name === "QuotaExceededError" ? "Storage is full." : e.message });
    }
  });
};
