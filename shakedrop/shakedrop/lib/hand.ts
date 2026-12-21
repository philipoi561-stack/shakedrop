export type Point = { x: number; y: number };
export type Hand = { pose: "fist" | "open" | null; x: number; y: number; size: number };
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function readHand(p: Point[]): Hand {
  const ratios = [8, 12, 16, 20].map((tip) => dist(p[tip], p[0]) / dist(p[tip - 2], p[0]));
  const pose = ratios.every((r) => r < 1) ? "fist" : ratios.every((r) => r > 1.15) ? "open" : null;
  return { pose, x: p[9].x, y: p[9].y, size: dist(p[0], p[9]) };
}

// Fires once when a hand goes from one held pose to the other. Losing the hand resets it.
export function createGesture(from: "fist" | "open", to: "fist" | "open", inZone: (h: Hand) => boolean = () => true) {
  let count = 0, ready = false;
  return (h: Hand | null) => {
    if (!h || !inZone(h)) { count = 0; ready = false; return false; }
    if (h.pose !== (ready ? to : from)) { count = 0; return false; }
    if (++count < 4) return false;
    count = 0; ready = !ready;
    return !ready;
  };
}
export const dropZone = (h: Hand) => h.x > 0.25 && h.x < 0.75 && h.y > 0.2 && h.y < 0.8 && h.size > 0.15;
