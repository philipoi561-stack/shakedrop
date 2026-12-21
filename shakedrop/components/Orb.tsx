export type Mood = "idle" | "search" | "found" | "shake" | "send" | "done";
export default function Orb({ mood, progress = 0 }: { mood: Mood; progress?: number }) {
  return (
    <div className={`orb ${mood}`} aria-hidden style={{ "--p": `${progress}%` } as React.CSSProperties}>
      <i /><i /><i /><b>{mood === "done" ? "✓" : mood === "send" ? `${Math.floor(progress)}%` : ""}</b>
    </div>
  );
}
