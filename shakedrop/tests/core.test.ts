import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import WebSocket from "ws";
import { createSender, createReceiver } from "../lib/transfer";
import { createShakeDetector } from "../lib/shake";
import { attachSignalling } from "../signalling.mjs";

function run(corrupt = false, reject = false) {
  return new Promise<{ result: string; out: Blob[] }>((resolve) => {
    const out: Blob[] = [];
    let tx: ReturnType<typeof createSender>;
    const rx = createReceiver((s) => queueMicrotask(() => tx.handle(s)), {
      offer: () => (reject ? rx.reject() : rx.accept()),
      file: (_, b) => out.push(b), done: () => {}, fail: () => {},
    });
    const ch = Object.assign(new EventTarget(), {
      readyState: "open", bufferedAmount: 0,
      send(d: string | Uint8Array) {
        const c = typeof d === "string" ? d : d.slice().buffer;
        if (corrupt && typeof c !== "string") new Uint8Array(c)[0] ^= 1;
        queueMicrotask(() => rx.handle(c as string | ArrayBuffer));
      },
    }) as unknown as RTCDataChannel;
    tx = createSender(ch, [new File(["x".repeat(700_000)], "a.txt"), new File([], "empty")], {
      done: () => resolve({ result: "done", out }), fail: (r) => resolve({ result: r, out }),
    });
    tx.start();
  });
}
test("multiple files arrive intact", async () => {
  const { result, out } = await run();
  assert.equal(result, "done");
  assert.deepEqual(out.map((b) => b.size), [700_000, 0]);
});
test("corruption is caught", async () => assert.match((await run(true)).result, /integrity/));
test("receiver can decline", async () => assert.match((await run(false, true)).result, /declined/));

test("shake needs repeated reversals", () => {
  const d = createShakeDetector();
  assert.equal(d(30, 0, 0, 0), false);
  for (let i = 1; i < 10; i++) assert.equal(d(30, 0, 0, i * 100), false);
  const s = createShakeDetector();
  assert.equal([0, 1, 2, 3, 4].filter((i) => s(i % 2 ? -20 : 20, 0, 0, i * 100)).length, 1);
});

test("pairing rejects bad and reused codes", async () => {
  const server = http.createServer();
  const { wss } = attachSignalling(server);
  await new Promise<void>((r) => server.listen(0, r));
  const url = `ws://localhost:${(server.address() as { port: number }).port}/ws`;
  const ask = async (m: object) => {
    const ws = new WebSocket(url);
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify(m));
    return new Promise<{ type: string; token: string }>((r) => ws.once("message", (d) => r(JSON.parse(String(d)))));
  };
  const { token } = await ask({ type: "create" });
  assert.equal((await ask({ type: "join", token: "nope" })).type, "error");
  assert.equal((await ask({ type: "join", token })).type, "joined");
  assert.equal((await ask({ type: "join", token })).type, "error");
  wss.clients.forEach((c) => c.terminate()); server.close();
});
