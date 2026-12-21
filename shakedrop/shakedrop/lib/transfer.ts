import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";

export const CHUNK = 16 * 1024;
const HIGH = 1024 * 1024, WINDOW = 8 * HIGH;
export type Sink = { write(b: ArrayBuffer): Promise<void>; close(): Promise<string | void>; abort(): Promise<void> };
export type Meta = { name: string; size: number; type: string; thumb?: string };
export type Events = {
  offer?: (files: Meta[]) => void;
  progress?: (done: number, total: number) => void;
  file?: (meta: Meta, url?: string) => void;
  done: () => void;
  fail: (reason: string) => void;
};

export function createSender(ch: RTCDataChannel, files: File[], on: Events, thumbs: (string | undefined)[] = []) {
  const total = files.reduce((n, f) => n + f.size, 0);
  let over = false, started = false, sent = 0, seen = 0, wake = () => {};
  const fail = (r: string) => { if (!over) { over = true; wake(); on.fail(r); } };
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
        while (!over && sent - seen > WINDOW) await new Promise<void>((r) => (wake = r));
        if (over) return;
        sent += bytes.length;
        hash.update(bytes);
        ch.send(bytes);
      }
      if (over) return;
      send({ type: "FILE_COMPLETE", hash: bytesToHex(hash.digest()) });
    }
  }
  return {
    start() {
      send({ type: "FILE_OFFER", files: files.map(({ name, size, type }, i) => ({ name, size, type, thumb: i < 16 ? thumbs[i] : undefined })) });
    },
    handle(data: unknown) {
      if (typeof data !== "string" || over) return;
      const m = JSON.parse(data);
      if (m.type === "FILE_ACCEPT" && !started) { started = true; pump().catch(() => fail("The transfer was interrupted.")); }
      else if (m.type === "FILE_REJECT") fail("The laptop declined the files.");
      else if (m.type === "FILE_PROGRESS") { seen = m.bytes; wake(); on.progress?.(m.bytes, total); }
      else if (m.type === "TRANSFER_DONE") { over = true; on.done(); }
      else if (m.type === "FILE_CANCEL") fail("The laptop cancelled the transfer.");
      else if (m.type === "TRANSFER_ERROR") fail(String(m.reason));
    },
    cancel() { send({ type: "FILE_CANCEL" }); fail("Transfer cancelled."); },
  };
}

export function createReceiver(send: (json: string) => void, open: (meta: Meta) => Promise<Sink>, on: Events) {
  let files: Meta[] = [], index = 0, got = 0, all = 0, total = 0, acked = 0;
  let accepted = false, over = false, hash = sha256.create(), sink: Sink | null = null;
  let queue = Promise.resolve();
  const post = (m: object) => send(JSON.stringify(m));
  const fail = (reason: string, tell = true) => {
    if (over) return;
    over = true; sink?.abort().catch(() => {}); sink = null;
    if (tell) post({ type: "TRANSFER_ERROR", reason });
    on.fail(reason);
  };
  async function take(data: string | ArrayBuffer) {
    if (over) return;
    const f = files[index];
    if (typeof data !== "string") {
      if (!accepted || !f || got + data.byteLength > f.size) return fail("Unexpected data received.");
      sink ??= await open(f);
      await sink.write(data);
      hash.update(new Uint8Array(data));
      got += data.byteLength; all += data.byteLength;
      if (all - acked >= 256 * 1024 || got === f.size) {
        acked = all; post({ type: "FILE_PROGRESS", bytes: all }); on.progress?.(all, total);
      }
      return;
    }
    const m = JSON.parse(data);
    if (m.type === "FILE_OFFER" && !files.length) {
      const list: Meta[] = Array.isArray(m.files) ? m.files : [];
      if (!list.length || !list.every((x) => typeof x?.name === "string" && Number.isSafeInteger(x.size) && x.size >= 0))
        return fail("Those files can’t be received.");
      files = list; total = list.reduce((n, x) => n + x.size, 0); on.offer?.(files);
    } else if (m.type === "FILE_COMPLETE" && accepted && f) {
      if (got !== f.size || bytesToHex(hash.digest()) !== m.hash) return fail(`${f.name} failed its integrity check.`);
      sink ??= await open(f);
      const url = (await sink.close()) || undefined;
      on.file?.(f, url);
      sink = null; got = 0; hash = sha256.create();
      if (++index === files.length) { over = true; post({ type: "TRANSFER_DONE" }); on.done(); }
    } else if (m.type === "FILE_CANCEL") fail("The phone cancelled the transfer.", false);
  }
  return {
    handle(data: string | ArrayBuffer) { queue = queue.then(() => take(data)).catch(() => fail("Couldn’t save. Check disk space and folder access.")); },
    accept() { accepted = true; post({ type: "FILE_ACCEPT" }); },
    reject() { over = true; post({ type: "FILE_REJECT" }); },
    close() { fail("The connection dropped.", false); },
  };
}
