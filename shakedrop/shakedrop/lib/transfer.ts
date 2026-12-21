import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";

export const CHUNK = 16 * 1024; // one DataChannel message; 64 KB measured 4x slower in Chromium
const READ = 1024 * 1024, HIGH = 1024 * 1024, WINDOW = 8 * HIGH;
export const STALL = 45_000, APPROVE = 5 * 60_000, BEAT = 5_000;
export type Sink = {
  offset?: number; // bytes already stored from an earlier attempt
  replay?(update: (b: Uint8Array) => void): Promise<void>;
  write(b: ArrayBuffer): Promise<void>;
  close(): Promise<string | void>;
  abort(): Promise<void>; // delete
  suspend?(): Promise<void>; // keep for resume
};
export type Meta = { name: string; size: number; type: string; thumb?: string; lastModified?: number };
export type Events = {
  offer?: (files: Meta[]) => void;
  progress?: (done: number, total: number) => void;
  file?: (meta: Meta, url?: string) => void;
  done: () => void;
  fail: (reason: string) => void;
};
export type Timing = { stall?: number; approve?: number; beat?: number };

// Timestamped stages, shown in the console after localStorage.setItem("sd-debug", "1").
const trace = (stage: string, info: object = {}) => {
  if (typeof localStorage !== "undefined" && localStorage.getItem?.("sd-debug"))
    console.log(`[transfer ${performance.now().toFixed(0)}ms] ${stage}`, JSON.stringify(info));
};
function watchdog(expire: () => void) {
  let t: ReturnType<typeof setTimeout> | undefined;
  return { set(ms: number) { clearTimeout(t); t = setTimeout(expire, ms); }, stop() { clearTimeout(t); } };
}

export function createSender(ch: RTCDataChannel, files: File[], on: Events, thumbs: (string | undefined)[] = [], timing: Timing = {}) {
  const { stall = STALL, approve = APPROVE, beat = BEAT } = timing;
  const total = files.reduce((n, f) => n + f.size, 0);
  let over = false, started = false, sent = 0, seen = 0, wake = () => {};
  let ready: ((offset: number) => void) | null = null, readyIndex = -1;
  const send = (m: object) => ch.readyState === "open" && ch.send(JSON.stringify(m));
  const end = () => { over = true; guard.stop(); wake(); ready?.(0); };
  const fail = (r: string) => { if (!over) { end(); trace("sender failed", { r, sent, seen }); on.fail(r); } };
  const guard = watchdog(() => {
    const r = total && seen >= total ? "Couldn’t confirm the other device saved it. Check there before sending again." : "The transfer stalled. Send the file again to resume.";
    send({ type: "FILE_INTERRUPTED" }); fail(r);
  });
  const drain = () => new Promise<void>((res) => {
    const go = () => { ch.removeEventListener("bufferedamountlow", go); ch.removeEventListener("close", go); res(); };
    ch.addEventListener("bufferedamountlow", go);
    ch.addEventListener("close", go);
    wake = go;
  });
  async function pump() {
    ch.bufferedAmountLowThreshold = HIGH / 2;
    for (let i = 0; i < files.length; i++) {
      const f = files[i], hash = sha256.create();
      const answer = new Promise<number>((r) => { ready = r; readyIndex = i; });
      send({ type: "FILE_BEGIN", index: i });
      const offset = await answer;
      ready = null;
      if (over) return;
      trace("file started", { i, size: f.size, offset });
      // Resume: hash what the receiver already has, without sending it.
      for (let o = 0, last = Date.now(); o < offset && !over; o += READ) {
        hash.update(new Uint8Array(await f.slice(o, Math.min(o + READ, offset)).arrayBuffer()));
        if (Date.now() - last > beat) { last = Date.now(); send({ type: "FILE_STATUS" }); guard.set(stall); }
      }
      sent += offset; seen = sent;
      for (let o = offset; o < f.size && !over; o += READ) {
        const block = new Uint8Array(await f.slice(o, o + READ).arrayBuffer());
        for (let p = 0; p < block.length; p += CHUNK) {
          const bytes = block.subarray(p, p + CHUNK);
          while (!over && ch.bufferedAmount > HIGH) await drain();
          while (!over && sent - seen > WINDOW) await new Promise<void>((r) => (wake = r));
          if (over) return;
          if (ch.readyState !== "open") throw new Error("closed");
          sent += bytes.length;
          hash.update(bytes);
          ch.send(bytes);
        }
      }
      if (over) return;
      trace("file bytes queued", { i, sent });
      send({ type: "FILE_COMPLETE", hash: bytesToHex(hash.digest()) });
    }
  }
  return {
    start() {
      guard.set(approve);
      send({ type: "FILE_OFFER", files: files.map(({ name, size, type, lastModified }, i) => ({ name, size, type, lastModified, thumb: i < 16 ? thumbs[i] : undefined })) });
    },
    handle(data: unknown) {
      if (typeof data !== "string" || over) return;
      const m = JSON.parse(data);
      if (!/^(FILE_|TRANSFER_)/.test(m.type)) return;
      if (started) guard.set(stall);
      if (m.type === "FILE_ACCEPT" && !started) { started = true; guard.set(stall); pump().catch(() => fail("The transfer was interrupted. Send the file again to resume.")); }
      else if (m.type === "FILE_READY" && m.index === readyIndex) ready?.(Number.isSafeInteger(m.offset) && m.offset >= 0 && m.offset <= files[readyIndex].size ? m.offset : 0);
      else if (m.type === "FILE_REJECT") fail("The other device declined the files.");
      else if (m.type === "FILE_PROGRESS") { seen = m.bytes; wake(); on.progress?.(m.bytes, total); }
      else if (m.type === "TRANSFER_DONE") { end(); trace("sender got final acknowledgement"); on.done(); }
      else if (m.type === "FILE_CANCEL") fail("The other device cancelled the transfer.");
      else if (m.type === "TRANSFER_ERROR") fail(String(m.reason));
    },
    cancel() { if (!over) { send({ type: "FILE_CANCEL" }); fail("Transfer cancelled."); } },
    // The connection or page went away: keep the receiver's partial file.
    interrupt() { fail("The connection dropped. Send the file again to resume."); },
  };
}

export function createReceiver(send: (json: string) => void, open: (meta: Meta) => Promise<Sink>, on: Events, timing: Timing = {}) {
  const { stall = STALL, beat = BEAT } = timing;
  let files: Meta[] = [], index = 0, got = 0, all = 0, total = 0, acked = 0;
  let accepted = false, over = false, hash = sha256.create(), sink: Sink | null = null;
  let queue = Promise.resolve();
  const post = (m: object) => send(JSON.stringify(m));
  const stop = (reason: string, keep: boolean, tell: boolean) => {
    if (over) return;
    over = true; guard.stop();
    const s = sink; sink = null;
    (keep ? s?.suspend?.() ?? s?.abort() : s?.abort())?.catch(() => {});
    trace("receiver stopped", { reason, got, keep });
    if (tell) post({ type: "TRANSFER_ERROR", reason });
    on.fail(reason);
  };
  const guard = watchdog(() => stop("The transfer stalled. Send the file again to resume.", true, true));
  // Long local work: tell the sender we are alive, but never wait forever.
  async function busy<T>(work: Promise<T>, size: number, what: string): Promise<T> {
    guard.stop();
    const pulse = setInterval(() => post({ type: "FILE_STATUS" }), beat);
    let limit: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([work, new Promise<never>((_, no) => (limit = setTimeout(() => no(new Error(`${what} took too long.`)), Math.max(stall, 60_000 + size / 5_000))))]);
    } finally { clearInterval(pulse); clearTimeout(limit); if (!over) guard.set(stall); }
  }
  async function begin(f: Meta) {
    const s = await busy(open(f).then((s) => { if (over) void (s.suspend?.() ?? s.abort()); return s; }), f.size, "Opening storage");
    if (over) return;
    sink = s; got = s.offset ?? 0; hash = sha256.create();
    if (got) await busy(s.replay!((b) => hash.update(b)), got, "Checking the partial file");
    all += got; acked = all;
    post({ type: "FILE_READY", index, offset: got });
    if (got) on.progress?.(all, total);
  }
  async function take(data: string | ArrayBuffer) {
    if (over) return;
    const f = files[index];
    if (typeof data !== "string") {
      const n = data.byteLength;
      if (!accepted || !f || !sink || got + n > f.size) return stop("Unexpected data received.", false, true);
      hash.update(new Uint8Array(data)); // before write(), which may hand the buffer to a worker
      await sink.write(data);
      if (over) return;
      got += n; all += n;
      guard.set(stall);
      if (all - acked >= 256 * 1024 || got === f.size) {
        acked = all; post({ type: "FILE_PROGRESS", bytes: all }); on.progress?.(all, total);
      }
      return;
    }
    const m = JSON.parse(data);
    if (m.type === "FILE_OFFER" && !files.length) {
      const list: Meta[] = Array.isArray(m.files) ? m.files : [];
      if (!list.length || !list.every((x) => typeof x?.name === "string" && Number.isSafeInteger(x.size) && x.size >= 0))
        return stop("Those files can’t be received.", false, true);
      files = list; total = list.reduce((n, x) => n + x.size, 0); on.offer?.(files);
    } else if (m.type === "FILE_BEGIN" && accepted && f && m.index === index && !sink) await begin(f);
    else if (m.type === "FILE_COMPLETE" && accepted && f && sink) {
      if (got !== f.size || bytesToHex(hash.digest()) !== m.hash) return stop(`${f.name} failed its integrity check.`, false, true);
      trace("verified", { index, got });
      const url = (await busy(sink.close(), f.size, "Saving")) || undefined;
      if (over) return;
      trace("saved", { index });
      sink = null;
      on.file?.(f, url);
      if (++index === files.length) { over = true; guard.stop(); post({ type: "TRANSFER_DONE" }); on.done(); }
    } else if (m.type === "FILE_CANCEL") stop("The sender cancelled the transfer.", false, false);
    else if (m.type === "FILE_INTERRUPTED") stop("The transfer stalled. Send the file again to resume.", true, false);
  }
  return {
    handle(data: string | ArrayBuffer) {
      if (accepted && !over) guard.set(stall);
      queue = queue.then(() => take(data)).catch((e) => stop(`Couldn’t save. ${e?.message || "Check disk space and folder access."}`, true, true));
    },
    accept() { accepted = true; guard.set(stall); post({ type: "FILE_ACCEPT" }); },
    reject() { over = true; post({ type: "FILE_REJECT" }); },
    close() { stop("The connection dropped. Send the file again to resume.", true, false); },
  };
}
