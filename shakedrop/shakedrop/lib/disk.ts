import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";
import type { Meta, Sink } from "./transfer";

export const safeName = (n: string) => n.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").replace(/^\.+|[. ]+$/g, "") || "file";
const BLOCK = 1024 * 1024;

// Disk-backed sink. The same file sent again continues from what is already stored.
export async function diskSink(meta: Meta, finish: (file: File) => string | void): Promise<Sink> {
  const key = bytesToHex(sha256(`${meta.name}\n${meta.size}\n${meta.lastModified ?? 0}`));
  const worker = new Worker("/disk-worker.js");
  const waiting = new Map<number, [(v: any) => void, (e: Error) => void]>();
  let next = 0;
  worker.onmessage = ({ data }) => {
    const [ok, no] = waiting.get(data.id)!;
    waiting.delete(data.id);
    data.error ? no(new Error(data.error)) : ok(data.v);
  };
  worker.onerror = () => waiting.forEach(([, no]) => no(new Error("Storage stopped responding.")));
  const call = (op: string, args: object = {}, move: ArrayBuffer[] = []) =>
    new Promise<any>((ok, no) => { waiting.set(++next, [ok, no]); worker.postMessage({ id: next, op, ...args }, move); });
  const end = async (op: "close" | "abort") => { try { await call(op); } finally { worker.terminate(); } };
  let offset: number;
  try { offset = await call("open", { name: key, size: meta.size }); }
  catch (e) { worker.terminate(); throw e; }
  let parts: ArrayBuffer[] = [], held = 0;
  const flush = async () => {
    if (!held) return;
    const data = await new Blob(parts).arrayBuffer();
    parts = []; held = 0;
    await call("write", { data }, [data]);
  };
  return {
    offset,
    async replay(update) {
      for (let from = 0; from < offset; from += BLOCK)
        update(new Uint8Array(await call("read", { from, length: Math.min(BLOCK, offset - from) })));
    },
    async write(data) { parts.push(data); if ((held += data.byteLength) >= BLOCK) await flush(); },
    async close() {
      await flush();
      await end("close");
      const root = await navigator.storage.getDirectory();
      const file = await (await (await root.getDirectoryHandle("incoming")).getFileHandle(key)).getFile();
      if (file.size !== meta.size) throw new Error("The saved file has the wrong size.");
      return finish(new File([file], safeName(meta.name), { type: meta.type })) || undefined;
    },
    suspend: async () => { try { await flush(); } finally { await end("close"); } },
    abort: () => end("abort"),
  };
}
