import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import WebSocket from "ws";
import { createSender, createReceiver } from "../lib/transfer";
import { createFlickDetector } from "../lib/shake";
import { attachSignalling } from "../signalling.mjs";

function run(corrupt = false, reject = false) {
  return new Promise<{ result: string; out: number[] }>((resolve) => {
    const out: number[] = [];
    let tx: ReturnType<typeof createSender>;
    const rx = createReceiver((s) => queueMicrotask(() => tx.handle(s)), async () => {
      let n = 0;
      return { write: async (b) => { n += b.byteLength; }, close: async () => { out.push(n); }, abort: async () => {} };
    }, {
      offer: () => (reject ? rx.reject() : rx.accept()),
      done: () => {}, fail: () => {},
    });
    const ch = Object.assign(new EventTarget(), {
      readyState: "open", bufferedAmount: 0,
      send(d: string | Uint8Array) {
        const c = typeof d === "string" ? d : d.slice().buffer;
        if (corrupt && typeof c !== "string") new Uint8Array(c)[0] ^= 1;
        queueMicrotask(() => rx.handle(c as string | ArrayBuffer));
      },
    }) as unknown as RTCDataChannel;
    tx = createSender(ch, [new File(["x".repeat(9_000_000)], "a.txt"), new File([], "empty")], {
      done: () => resolve({ result: "done", out }), fail: (r) => resolve({ result: r, out }),
    });
    tx.start();
  });
}
test("multiple files arrive intact", async () => {
  const { result, out } = await run();
  assert.equal(result, "done");
  assert.deepEqual(out, [9_000_000, 0]);
});
test("corruption is caught", async () => assert.match((await run(true)).result, /integrity/));
test("receiver can decline", async () => assert.match((await run(false, true)).result, /declined/));

test("one flick fires; walking, a slow lift and a bare twist do not", () => {
  const d = createFlickDetector();
  for (let t = 0; t < 3000; t += 16) assert.equal(d(60 + 25 * Math.sin(t / 80), 4, t), false);
  for (let i = 0; i < 60; i++) assert.equal(d(Math.min(260, i * 6), 4, 4000 + i * 16), false);
  d(20, 0, 6000);
  assert.equal(d(320, 1, 6050), false);
  assert.equal(d(320, 6, 6100), true);
  assert.equal(d(320, 6, 6150), false);
});

test("a paired phone can rejoin; unknown codes cannot", async () => {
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
  assert.equal((await ask({ type: "join", token })).type, "joined");
  wss.clients.forEach((c) => c.terminate()); server.close();
});

test("a returning laptop tells the waiting phone to retry", async () => {
  const server = http.createServer();
  const { wss } = attachSignalling(server);
  await new Promise<void>((r) => server.listen(0, r));
  const seen: string[] = [];
  const open = async (m: object) => {
    const ws = new WebSocket(`ws://localhost:${(server.address() as { port: number }).port}/ws`);
    ws.on("message", (d) => seen.push(JSON.parse(String(d)).type));
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify(m));
    await new Promise((r) => setTimeout(r, 50));
  };
  const token = "a".repeat(22);
  await open({ type: "create", token });
  await open({ type: "join", token });
  await open({ type: "create", token });
  assert.ok(seen.includes("left"));
  assert.equal(wss.clients.size, 2, "the replaced laptop tab is closed");
  wss.clients.forEach((c) => c.terminate()); server.close();
});
