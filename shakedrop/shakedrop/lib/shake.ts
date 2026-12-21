// One wrist flick: a sharp rise in rotation from a calm hand, with a little push behind it.
export function createFlickDetector() {
  let calmAt = -1e9, quietUntil = 0, noise = 40;
  return (rot: number | null, push: number, t: number) => {
    const gyro = rot !== null;
    const level = gyro ? rot : push * 20; // no gyroscope: judge by acceleration alone
    if (level < 90) { calmAt = t; noise = noise * 0.97 + level * 0.03; return false; }
    const bar = Math.min(300, Math.max(200, noise * 4));
    if (t < quietUntil || level < bar || t - calmAt > 220 || (gyro && push < 3)) return false;
    quietUntil = t + 1200;
    return true;
  };
}

export async function watchFlick(onFlick: () => void) {
  if (typeof DeviceMotionEvent === "undefined") return null;
  const D = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
  if (D.requestPermission && (await D.requestPermission().catch(() => "denied")) !== "granted") return null;
  const detect = createFlickDetector();
  let g: number[] | null = null;
  const handler = (e: DeviceMotionEvent) => {
    let a = e.acceleration;
    let push: number;
    if (a?.x != null) push = Math.hypot(a.x, a.y ?? 0, a.z ?? 0);
    else {
      const i = e.accelerationIncludingGravity;
      if (i?.x == null) return;
      const v = [i.x, i.y ?? 0, i.z ?? 0];
      g = g ? g.map((x, k) => x * 0.8 + v[k] * 0.2) : v;
      push = Math.hypot(...v.map((x, k) => x - g![k]));
    }
    const r = e.rotationRate;
    const rot = r?.alpha != null ? Math.hypot(r.alpha, r.beta ?? 0, r.gamma ?? 0) : null;
    if (detect(rot, push, e.timeStamp)) onFlick();
  };
  window.addEventListener("devicemotion", handler);
  return () => window.removeEventListener("devicemotion", handler);
}
