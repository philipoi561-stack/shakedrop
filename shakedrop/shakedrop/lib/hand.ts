export type Point = { x: number; y: number };
export type Hand = { pose: "fist" | "open" | null; x: number; y: number; size: number };
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// Landmarks are 0 to 1 on each axis, so x is rescaled by the frame shape before measuring.
export function readHand(p: Point[], aspect = 1): Hand {
  const d = (a: number, b: number) => dist({ x: p[a].x * aspect, y: p[a].y }, { x: p[b].x * aspect, y: p[b].y });
  const r = [8, 12, 16, 20].map((tip) => d(tip, 0) / d(tip - 2, 0));
  const curled = r.filter((v) => v < 1.05).length, open = r.filter((v) => v > 1.12).length;
  const pose = curled >= 3 && open === 0 ? "fist" : open >= 3 && curled === 0 ? "open" : null;
  return { pose, x: p[9].x, y: p[9].y, size: d(0, 9) };
}

// Fires once on a change from one held pose to the other. Brief tracking gaps are
// forgiven, and only frames that actually show the target pose can ever fire it.
export function createGesture(from: "fist" | "open", to: "fist" | "open", inZone: (h: Hand) => boolean = () => true, now = () => performance.now()) {
  let count = 0, ready = false, seen = 0;
  return (h: Hand | null) => {
    const t = now();
    if (t - seen > 500) { count = 0; ready = false; }
    if (!h || !inZone(h) || !h.pose) return false;
    seen = t;
    if (h.pose !== (ready ? to : from)) { count = 0; return false; }
    if (++count < 2) return false;
    count = 0; ready = !ready;
    return !ready;
  };
}
export const dropZone = (h: Hand) => h.x > 0.08 && h.x < 0.92 && h.y > 0.05 && h.y < 0.95 && h.size > 0.09;
