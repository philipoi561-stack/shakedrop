import test from "node:test";
import assert from "node:assert/strict";
import { createSender, createReceiver, CHUNK, type Sink } from "../lib/transfer";

const T = { stall: 300, approve: 300, beat: 50 };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const data = new Uint8Array(3_000_000).map((_, i) => (i * 7 + (i >> 16)) & 255);
const file = new File([data], "a.bin", { lastModified: 1 });
type Store = { bytes: number[]; saved: number; deleted: number };
type Opt = { drop?: string; twice?: string; cutAfter?: number; dup?: boolean; write?: () => Promise<void>; close?: () => Promise<void>; store?: Store };

function run(o: Opt = {}) {
  const store = o.store ?? { bytes: [], saved: 0, deleted: 0 };
  let frames = 0, cut = false, done = 0;
  return new Promise<{ result: string; rx: string; store: Store; frames: number; done: number }>((resolve) => {
    let rxResult = "";
    const finish = (result: string) => setTimeout(() => resolve({ result, rx: rxResult, store, frames, done }), 400);
    const sink = async (): Promise<Sink> => ({
      offset: store.bytes.length,
      replay: async (u) => u(new Uint8Array(store.bytes)),
      write: async (b) => { await o.write?.(); for (const v of new Uint8Array(b)) store.bytes.push(v); },
      close: async () => { await o.close?.(); store.saved++; },
      abort: async () => { store.bytes.length = 0; store.deleted++; },
      suspend: async () => {},
    });
    let tx: ReturnType<typeof createSender>;
    const rx = createReceiver((s) => queueMicrotask(() => {
      if (o.drop && s.includes(o.drop)) return;
      tx.handle(s); if (o.twice && s.includes(o.twice)) tx.handle(s);
    }), sink, { offer: () => rx.accept(), done: () => (rxResult = "done"), fail: (r) => (rxResult = r) }, T);
    const ch = Object.assign(new EventTarget(), {
      readyState: "open", bufferedAmount: 0,
      send(d: string | Uint8Array) {
        if (cut) return;
        if (typeof d !== "string") {
          if (++frames === o.cutAfter) { cut = true; setTimeout(() => { rx.close(); tx.interrupt(); }); return; }
        }
        const c = typeof d === "string" ? d : d.slice().buffer, n = frames;
        queueMicrotask(() => { rx.handle(c as string | ArrayBuffer); if (o.dup && typeof c !== "string" && n === 1) rx.handle((c as ArrayBuffer).slice(0)); });
      },
    }) as unknown as RTCDataChannel;
    tx = createSender(ch, [file], { done: () => { done++; finish("done"); }, fail: finish }, [], T);
    tx.start();
  });
}

test("a lost final acknowledgement ends in an error, not a frozen 100%", async () => {
  const r = await run({ drop: "TRANSFER_DONE" });
  assert.match(r.result, /confirm/); assert.equal(r.store.saved, 1);
});
test("a save slower than the stall limit still completes", async () => assert.equal((await run({ close: () => sleep(800) })).result, "done"));
test("a failed save reports the real error", async () => {
  const r = await run({ close: async () => { throw new Error("Storage is full."); } });
  assert.match(r.result, /Storage is full/);
});
test("a write that never returns times out on both sides", async () => {
  const r = await run({ write: () => new Promise(() => {}) });
  assert.match(r.result, /stalled/); assert.match(r.rx, /stalled/);
});
test("a duplicate completion event completes once", async () => assert.equal((await run({ twice: "TRANSFER_DONE" })).done, 1));
test("a duplicated chunk is rejected, never saved", async () => {
  const r = await run({ dup: true });
  assert.notEqual(r.result, "done"); assert.equal(r.store.saved, 0);
});
test("a dropped link resumes from the stored bytes", async () => {
  const a = await run({ cutAfter: 20 });
  assert.match(a.result, /resume/); assert.equal(a.store.bytes.length, 19 * CHUNK); assert.equal(a.store.deleted, 0);
  const b = await run({ store: a.store });
  assert.equal(b.result, "done"); assert.equal(b.frames, Math.ceil((data.length - 19 * CHUNK) / CHUNK));
  assert.ok(Buffer.from(b.store.bytes).equals(Buffer.from(data)));
});
test("a damaged partial file fails verification and is deleted", async () => {
  const r = await run({ store: { bytes: [9, 9, 9], saved: 0, deleted: 0 } });
  assert.match(r.result, /integrity/); assert.equal(r.store.deleted, 1); assert.equal(r.store.saved, 0);
});
