import test from "node:test";
import assert from "node:assert/strict";
import { createGesture, dropZone, type Hand } from "../lib/hand";
import { createSession, TTL } from "../lib/handoff";

const hand = (pose: Hand["pose"], x = 0.5): Hand => ({ pose, x, y: 0.5, size: 0.25 });
const feed = (g: ReturnType<typeof createGesture>, h: Hand | null) => [1, 2, 3, 4].filter(() => g(h)).length;

test("drop needs a fist then an open hand inside the zone", () => {
  const g = createGesture("fist", "open", dropZone);
  assert.equal(feed(g, hand("open")), 0);
  feed(g, hand("fist")); assert.equal(feed(g, hand("open", 0.05)), 0);
  feed(g, hand("fist")); assert.equal(feed(g, null), 0); assert.equal(feed(g, hand("open")), 0);
  feed(g, hand("fist")); assert.equal(feed(g, hand("open")), 1);
});
test("a session is used once, by the right id, before it expires", () => {
  let now = 0;
  const s = createSession(() => now);
  s.start("a");
  assert.equal(s.take("b"), false); assert.equal(s.take("a"), true); assert.equal(s.take("a"), false);
  s.start("c"); now = TTL + 1; assert.equal(s.take("c"), false);
});
