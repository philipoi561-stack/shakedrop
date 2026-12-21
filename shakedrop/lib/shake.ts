// A shake is four hard direction reversals within 900 ms; one jolt or a swing is ignored.
export function createShakeDetector(threshold = 14) {
  let last = [0, 0, 0], hits: number[] = [], quietUntil = 0;
  return (x: number, y: number, z: number, t: number) => {
    if (t < quietUntil || Math.hypot(x, y, z) < threshold) return false;
    const reversed = x * last[0] + y * last[1] + z * last[2] < 0;
    last = [x, y, z];
    if (!reversed || t - (hits.at(-1) ?? -1e9) < 60) return false;
    hits = [...hits.filter((h) => t - h < 900), t];
    if (hits.length < 4) return false;
    hits = []; quietUntil = t + 2000;
    return true;
  };
}

export async function watchShake(threshold: number, onShake: () => void) {
  if (typeof DeviceMotionEvent === "undefined") return null;
  const D = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
  if (D.requestPermission && (await D.requestPermission().catch(() => "denied")) !== "granted") return null;
  const detect = createShakeDetector(threshold);
  const handler = (e: DeviceMotionEvent) => {
    const a = e.acceleration;
    if (a?.x != null && detect(a.x, a.y ?? 0, a.z ?? 0, e.timeStamp)) onShake();
  };
  window.addEventListener("devicemotion", handler);
  return () => window.removeEventListener("devicemotion", handler);
}
