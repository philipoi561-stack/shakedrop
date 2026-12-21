import test from "node:test";
import assert from "node:assert/strict";
import { createGesture, dropZone, readHand, type Hand } from "../lib/hand";
import { createSession, TTL } from "../lib/handoff";

// A synthetic hand: wrist below, four fingers either straight or folded back.
function points(folded: number, aspect = 1) {
  const p = Array.from({ length: 21 }, () => ({ x: 0.5 / aspect, y: 0.8 }));
  p[9] = { x: 0.5 / aspect, y: 0.6 };
  [8, 12, 16, 20].forEach((tip, i) => {
    const x = (0.44 + i * 0.04) / aspect;
    p[tip - 2] = { x, y: 0.55 };
    p[tip] = { x, y: i < folded ? 0.65 : 0.4 };
  });
  return p;
}
test("reads a fist, an open hand and an unsure one at any frame shape", () => {
  for (const a of [0.56, 1, 1.78]) {
    assert.equal(readHand(points(4, a), a).pose, "fist");
    assert.equal(readHand(points(3, a), a).pose, null);
    assert.equal(readHand(points(0, a), a).pose, "open");
  }
});

const hand = (pose: Hand["pose"], x = 0.5): Hand => ({ pose, x, y: 0.5, size: 0.25 });
test("drop survives a short blur but never fires from lost tracking", () => {
  let t = 1000;
  const g = createGesture("fist", "open", dropZone, () => t);
  const see = (h: Hand | null, ms = 40) => { t += ms; return g(h); };
  see(hand("open")); assert.equal(see(hand("open")), false);
  see(hand("fist")); see(hand("fist")); see(null); see(hand(null));
  see(hand("open")); assert.equal(see(hand("open")), true);
  see(hand("fist")); see(hand("fist")); assert.equal(see(null, 800), false);
  see(hand("open")); assert.equal(see(hand("open")), false);
  see(hand("fist")); see(hand("fist"));
  see(hand("open", 0.02)); assert.equal(see(hand("open", 0.02)), false);
});
test("a session is used once, by the right id, before it expires", () => {
  let now = 0;
  const s = createSession(() => now);
  s.start("a");
  assert.equal(s.take("b"), false); assert.equal(s.take("a"), true); assert.equal(s.take("a"), false);
  s.start("c"); now = TTL + 1; assert.equal(s.take("c"), false);
});
