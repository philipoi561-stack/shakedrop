import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";

export const CHUNK = 16 * 1024, MAX_BYTES = 1024 ** 3;
const HIGH = 1024 * 1024;
export type Meta = { name: string; size: number; type: string };
export type Events = {
  offer?: (files: Meta[]) => void;
  progress?: (done: number, total: number) => void;
  file?: (meta: Meta, blob: Blob) => void;
  done: () => void;
  fail: (reason: string) => void;
};

export function createSender(ch: RTCDataChannel, files: File[], on: Events) {
  const total = files.reduce((n, f) => n + f.size, 0);
  let over = false, started = false;
  const fail = (r: string) => { if (!over) { over = true; on.fail(r); } };
  const send = (m: object) => ch.readyState === "open" && ch.send(JSON.stringify(m));
  const drain = () => new Promise<void>((res) => {
    const go = () => { ch.removeEventListener("bufferedamountlow", go); ch.removeEventListener("close", go); res(); };
    ch.addEventListener("bufferedamountlow", go);
    ch.addEventListener("close", go);
  });
  async function pump() {
    ch.bufferedAmountLowThreshold = HIGH / 2;
    for (const f of files) {
      const hash = sha256.create();
      for (let o = 0; o < f.size; o += CHUNK) {
        const bytes = new Uint8Array(await f.slice(o, o + CHUNK).arrayBuffer());
        if (ch.bufferedAmount > HIGH) await drain();
        if (over) return;
        hash.update(bytes);
        ch.send(bytes);
      }
      if (over) return;
      send({ type: "FILE_COMPLETE", hash: bytesToHex(hash.digest()) });
    }
  }
  return {
    start() {
      if (total > MAX_BYTES || files.length > 100) return fail("The limit is 100 files and 1 GB per drop.");
      send({ type: "FILE_OFFER", files: files.map(({ name, size, type }) => ({ name, size, type })) });
    },
    handle(data: unknown) {
      if (typeof data !== "string" || over) return;
      const m = JSON.parse(data);
      if (m.type === "FILE_ACCEPT" && !started) { started = true; pump().catch(() => fail("The transfer was interrupted.")); }
      else if (m.type === "FILE_REJECT") fail("The laptop declined the files.");
      else if (m.type === "FILE_PROGRESS") on.progress?.(m.bytes, total);
      else if (m.type === "TRANSFER_DONE") { over = true; on.done(); }
      else if (m.type === "FILE_CANCEL") fail("The laptop cancelled the transfer.");
      else if (m.type === "TRANSFER_ERROR") fail(String(m.reason));
    },
    cancel() { send({ type: "FILE_CANCEL" }); fail("Transfer cancelled."); },
  };
}

export function createReceiver(send: (json: string) => void, on: Events) {
  let files: Meta[] = [], index = 0, parts: ArrayBuffer[] = [], got = 0, all = 0, total = 0, acked = 0;
  let accepted = false, over = false, hash = sha256.create();
  const post = (m: object) => send(JSON.stringify(m));
  const fail = (reason: string, tell = true) => {
    if (over) return;
    over = true; parts = [];
    if (tell) post({ type: "TRANSFER_ERROR", reason });
    on.fail(reason);
  };
  return {
    handle(data: string | ArrayBuffer) {
      if (over) return;
      if (typeof data !== "string") {
        const f = files[index];
        if (!accepted || !f || got + data.byteLength > f.size) return fail("Unexpected data received.");
        parts.push(data); hash.update(new Uint8Array(data));
        got += data.byteLength; all += data.byteLength;
        if (all - acked >= 256 * 1024 || got === f.size) {
          acked = all;
          post({ type: "FILE_PROGRESS", bytes: all });
          on.progress?.(all, total);
        }
        return;
      }
      let m;
      try { m = JSON.parse(data); } catch { return fail("Unreadable message."); }
      if (m.type === "FILE_OFFER" && !files.length) {
        const list: Meta[] = Array.isArray(m.files) ? m.files : [];
        const ok = list.length > 0 && list.length <= 100 && list.every((f) =>
          typeof f?.name === "string" && f.name.length <= 255 && Number.isSafeInteger(f.size) && f.size >= 0);
        total = ok ? list.reduce((n, f) => n + f.size, 0) : 0;
        if (!ok || total > MAX_BYTES) return fail("Those files can’t be received.");
        files = list; on.offer?.(files);
      } else if (m.type === "FILE_COMPLETE" && accepted) {
        const f = files[index];
        if (!f || got !== f.size || bytesToHex(hash.digest()) !== m.hash) return fail(`${f?.name ?? "A file"} failed its integrity check.`);
        on.file?.(f, new Blob(parts, { type: "application/octet-stream" }));
        parts = []; got = 0; hash = sha256.create();
        if (++index === files.length) { over = true; post({ type: "TRANSFER_DONE" }); on.done(); }
      } else if (m.type === "FILE_CANCEL") fail("The phone cancelled the transfer.", false);
    },
    accept() { accepted = true; post({ type: "FILE_ACCEPT" }); },
    reject() { over = true; post({ type: "FILE_REJECT" }); },
    cancel() { post({ type: "FILE_CANCEL" }); fail("Transfer cancelled.", false); },
  };
}
