"use client";
import { useEffect, useRef, useState } from "react";
import Card from "./Card";
import { useHand, warm } from "@/lib/useHand";
import { createGesture } from "@/lib/hand";
import { createSession, parseSignal, TTL } from "@/lib/handoff";
import { createSender } from "@/lib/transfer";
import { play, unlock, whoosh } from "@/lib/sound";

export default function HandSend({ dc }: { dc: RTCDataChannel }) {
  const [file, setFile] = useState<File | null>(null);
  const [stage, setStage] = useState<"ready" | "grabbed" | "sending" | "done">("ready");
  const [note, setNote] = useState("");
  const [pct, setPct] = useState(0);
  const [error, setError] = useState("");
  const [armed, setArmed] = useState(false);
  const sentAt = useRef(0);
  useEffect(() => { void warm().catch(() => {}); }, []);
  const card = useRef<HTMLDivElement>(null), timer = useRef(0);
  const session = useRef(createSession()), grab = useRef(createGesture("open", "fist"));
  const tx = useRef<ReturnType<typeof createSender> | null>(null);
  const say = (m: object) => dc.readyState === "open" && dc.send(JSON.stringify(m));
  const reset = (msg = "") => {
    clearTimeout(timer.current);
    if (session.current.id) say({ type: "GRAB_CANCELLED", id: session.current.id });
    session.current.end(); setStage("ready"); setNote(msg);
  };

  const eye = useHand(!!file && (stage === "ready" || stage === "grabbed"), (h) => {
    if (h && stage === "grabbed" && card.current) card.current.style.translate = `${(0.5 - h.x) * 70}vw ${(h.y - 0.5) * 60}vh`;
    if (stage === "ready" && grab.current(h)) {
      const id = crypto.randomUUID();
      session.current.start(id); say({ type: "GRAB_STARTED", id }); sentAt.current = performance.now(); setArmed(false); setStage("grabbed"); setNote("Ready for handoff"); play("grab");
      timer.current = window.setTimeout(() => reset("Handoff timed out. Grab it again."), TTL);
    }
  }, setNote);

  const begin = (id: string, f: File) => {
    clearTimeout(timer.current); say({ type: "HANDOFF_CONFIRMED", id });
    setStage("sending"); setPct(0); setError(""); whoosh();
    tx.current = createSender(dc, [f], {
      progress: (d, t) => setPct(t ? (d / t) * 100 : 100),
      done: () => { tx.current = null; setStage("done"); setNote("Delivered and verified. Tap Save on the phone."); play("done"); },
      fail: (r) => { tx.current = null; setStage("ready"); setNote(""); setError(r); },
    });
    tx.current.start();
  };
  const sendNow = () => {
    if (!file) return;
    unlock();
    const id = session.current.id || crypto.randomUUID();
    session.current.end();
    say({ type: "GRAB_STARTED", id, direct: true });
    begin(id, file);
  };

  useEffect(() => {
    const on = (e: MessageEvent) => {
      tx.current?.handle(e.data);
      const m = parseSignal(e.data);
      if (m?.type === "RECEIVER_ARMED" && m.id === session.current.id) {
        setArmed(true);
        if (location.search.includes("debug")) setNote(`Phone armed in ${Math.round(performance.now() - sentAt.current)} ms`);
      }
      if (m?.type !== "DROP_DETECTED" || !file || !session.current.take(m.id)) return;
      begin(m.id, file);
    };
    dc.addEventListener("message", on);
    return () => dc.removeEventListener("message", on);
  }, [dc, file]);
  useEffect(() => () => { clearTimeout(timer.current); tx.current?.interrupt(); }, []);

  return (
    <aside className="handsend">
      <label className="pick" onClick={unlock}>{file ? "Choose another file" : "Send to phone"}
        <input type="file" disabled={stage === "grabbed" || stage === "sending"} onChange={(e) => { setFile(e.target.files?.[0] ?? null); setStage("ready"); setNote("Show your open hand, then close it to grab."); e.target.value = ""; }} />
      </label>
      {file && stage !== "done" && <div ref={card} className={stage === "sending" ? "stack throw" : stage === "grabbed" ? "stack held" : "stack"}><Card file={file} /></div>}
      {stage === "grabbed" && <h2>FILE GRABBED</h2>}
      {stage === "grabbed" && <p>{armed ? "Phone ready. Drop it." : "Waiting for the phone camera."}</p>}
      {file && !eye.ready && stage === "ready" && <p>Starting camera...</p>}
      <pre className="debug">{eye.debug}</pre>
      <p role="status">{stage === "sending" ? pct < 100 ? `${Math.floor(pct)}%` : "Verifying and saving on the phone..." : note}</p>
      {error && <p role="alert">{error}</p>}
      {file && (stage === "ready" || stage === "grabbed") && <button onClick={sendNow}>Send now</button>}
      {file && <button className="link" onClick={() => { tx.current?.cancel(); reset(); setFile(null); }}>Cancel</button>}
    </aside>
  );
}
