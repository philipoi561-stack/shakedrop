"use client";
import { useEffect, useRef } from "react";
export type Mood = "idle" | "search" | "found" | "shake" | "send" | "done";
export default function Orb({ mood, progress = 0 }: { mood: Mood; progress?: number }) {
  const ref = useRef<HTMLCanvasElement>(null), live = useRef({ mood, progress, since: 0 });
  if (live.current.mood !== mood) live.current.since = performance.now();
  live.current.mood = mood; live.current.progress = progress;
  useEffect(() => {
    const c = ref.current!.getContext("2d")!, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let id = 0;
    const draw = (now: number) => {
      const { mood, progress, since } = live.current, t = calm ? 0 : now / 1000, age = (now - since) / 1000;
      const burst = !calm && (mood === "shake" || mood === "done") ? Math.max(0, 1 - age / 1.4) : 0;
      c.clearRect(0, 0, 600, 600); c.globalCompositeOperation = "lighter";
      ["82,123,255", "66,232,255", "150,102,255", "236,121,217"].forEach((rgb, i) => {
        const a = t * (mood === "send" ? 2.4 : 0.7) + i * 1.57;
        const x = 300 + Math.cos(a) * 45, y = 300 + Math.sin(a * 1.3) * 45;
        const r = 150 + Math.sin(t * 1.4 + i) * 14 + burst * 70;
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${mood === "done" ? "101,230,164" : rgb},.75)`);
        g.addColorStop(1, "rgba(0,0,0,0)");
        c.fillStyle = g; c.fillRect(0, 0, 600, 600);
      });
      c.fillStyle = "#fff";
      for (let i = 0; i < (calm ? 0 : 60); i++) {
        const flow = mood === "send" ? (t * 0.6 + i / 60) % 1 : 0;
        const d = mood === "send" ? 280 - flow * 190 : 150 + (i % 7) * 9 + burst * (1 - burst) * 400;
        const a = i * 2.4 + t * 0.25 + flow * 2;
        c.globalAlpha = mood === "send" ? flow : 0.25 + burst * 0.7;
        c.beginPath(); c.arc(300 + Math.cos(a) * d, 300 + Math.sin(a) * d, 2.5, 0, 7); c.fill();
      }
      c.globalAlpha = 1;
      if (mood === "send") { c.strokeStyle = "#fff"; c.lineWidth = 5; c.beginPath(); c.arc(300, 300, 200, -1.57, -1.57 + progress * 0.0628); c.stroke(); }
      id = requestAnimationFrame(draw);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <div className="orb">
      <canvas ref={ref} width={600} height={600} aria-hidden />
      <b>{mood === "done" ? "✓" : mood === "send" ? `${Math.floor(progress)}%` : ""}</b>
    </div>
  );
}
