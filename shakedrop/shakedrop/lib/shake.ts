// One back-and-forth fires. The bar rises with background movement, so walking is ignored.
export function createShakeDetector() {
  let last = [0, 0, 0], hits: number[] = [], quietUntil = 0, noise = 2;
  return (x: number, y: number, z: number, t: number) => {
    const force = Math.hypot(x, y, z), bar = Math.min(22, Math.max(12, noise * 2.5));
    if (force < bar) { noise = noise * 0.98 + force * 0.02; return false; }
    if (t < quietUntil) return false;
    const reversed = x * last[0] + y * last[1] + z * last[2] < 0;
    last = [x, y, z];
    if (hits.length && (!reversed || t - hits[hits.length - 1] < 50)) return false;
    hits = [...hits.filter((h) => t - h < 600), t];
    if (hits.length < 3) return false;
    hits = []; quietUntil = t + 1500;
    return true;
  };
}

export async function watchShake(onShake: () => void) {
  if (typeof DeviceMotionEvent === "undefined") return null;
  const D = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
  if (D.requestPermission && (await D.requestPermission().catch(() => "denied")) !== "granted") return null;
  const detect = createShakeDetector();
  const handler = (e: DeviceMotionEvent) => {
    const a = e.acceleration;
    if (a?.x != null && detect(a.x, a.y ?? 0, a.z ?? 0, e.timeStamp)) onShake();
  };
  window.addEventListener("devicemotion", handler);
  return () => window.removeEventListener("devicemotion", handler);
}
