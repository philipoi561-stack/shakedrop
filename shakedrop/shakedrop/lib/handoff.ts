export type Signal = { type: "GRAB_STARTED" | "DROP_DETECTED" | "HANDOFF_CONFIRMED" | "GRAB_CANCELLED" | "RECEIVER_ARMED"; id: string; direct?: boolean };
export const TTL = 30_000;

export function parseSignal(data: unknown): Signal | null {
  if (typeof data !== "string") return null;
  try {
    const m = JSON.parse(data);
    return /^(GRAB_STARTED|DROP_DETECTED|HANDOFF_CONFIRMED|GRAB_CANCELLED|RECEIVER_ARMED)$/.test(m.type) && typeof m.id === "string" ? m : null;
  } catch { return null; }
}

// One live session at a time. take() succeeds once, only for the right id and before it expires.
export function createSession(now = () => Date.now()) {
  let id = "", at = 0;
  return {
    start(next: string) { id = next; at = now(); },
    take(other: string) { const ok = !!id && other === id && now() - at < TTL; if (ok) id = ""; return ok; },
    end() { id = ""; },
    get id() { return id; },
  };
}
