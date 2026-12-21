"use client";
import { useEffect, useRef, useState } from "react";
import { useHand, warm } from "@/lib/useHand";
import { createGesture, dropZone } from "@/lib/hand";
import { createSession, parseSignal, TTL } from "@/lib/handoff";
import { createReceiver } from "@/lib/transfer";
import { play, unlock } from "@/lib/sound";

type Got = { name: string; url: string; image: boolean };
export default function HandCatch({ dc }: { dc: RTCDataChannel }) {
  const [on, setOn] = useState(false);
  const [stage, setStage] = useState<"idle" | "waiting" | "receiving" | "done">("idle");
  const [note, setNote] = useState("");
  const [near, setNear] = useState(0);
  const [pct, setPct] = useState(0);
  const [got, setGot] = useState<Got | null>(null);
  const session = useRef(createSession()), drop = useRef(createGesture("fist", "open", dropZone));
  const rx = useRef<ReturnType<typeof createReceiver> | null>(null), timer = useRef(0), sent = useRef(false);
  const end = (msg: string) => { clearTimeout(timer.current); session.current.end(); setStage("idle"); setNote(msg); };

  const eye = useHand(on && stage !== "done", (h) => {
    if (!session.current.id || sent.current) return;
    setNear(h ? Math.min(1, h.size / 0.3) : 0);
    if (drop.current(h)) {
      navigator.vibrate?.(80);
      sent.current = true;
      dc.send(JSON.stringify({ type: "DROP_DETECTED", id: session.current.id }));
    }
  }, setNote);
  const [id, setId] = useState("");
  useEffect(() => {
    if (id && eye.ready && stage === "waiting" && dc.readyState === "open") dc.send(JSON.stringify({ type: "RECEIVER_ARMED", id }));
  }, [id, eye.ready]);

  useEffect(() => {
    const message = (e: MessageEvent) => {
      rx.current?.handle(e.data);
      const m = parseSignal(e.data);
      if (!m) return;
      if (m.type === "GRAB_STARTED") {
        session.current.start(m.id); setId(m.id); sent.current = !!m.direct; drop.current = createGesture("fist", "open", dropZone);
        setStage("waiting"); setGot(null); setNote("Waiting for your drop..."); play("land"); navigator.vibrate?.(60);
        clearTimeout(timer.current); timer.current = window.setTimeout(() => end("Handoff expired."), TTL);
      } else if (m.type === "GRAB_CANCELLED" && m.id === session.current.id) end("Handoff cancelled.");
      else if (m.type === "HANDOFF_CONFIRMED" && sent.current && session.current.take(m.id)) {
        clearTimeout(timer.current); setStage("receiving"); setPct(0); setNote("RECEIVING FILE");
        rx.current = createReceiver((s) => dc.readyState === "open" && dc.send(s), async (meta) => {
          const parts: ArrayBuffer[] = [];
          return {
            write: async (b) => { parts.push(b); },
            abort: async () => { parts.length = 0; },
            close: async () => URL.createObjectURL(new Blob(parts, { type: meta.type })),
          };
        }, {
          offer: () => rx.current!.accept(),
          progress: (d, t) => setPct(t ? (d / t) * 100 : 100),
          file: (f, url) => setGot({ name: f.name, url: url!, image: /^image\/(png|jpe?g|gif|webp)$/.test(f.type) }),
          done: () => { setStage("done"); setNote("Verified. Tap Save to keep it."); play("done"); },
          fail: (r) => end(r),
        });
      }
    };
    const hidden = () => { if (document.hidden && session.current.id) end("Paused. Keep this page open, then grab again."); };
    dc.addEventListener("message", message);
    document.addEventListener("visibilitychange", hidden);
    return () => { dc.removeEventListener("message", message); document.removeEventListener("visibilitychange", hidden); rx.current?.close(); clearTimeout(timer.current); };
  }, [dc]);

  if (!on && stage === "idle") return <button className="quiet" onClick={() => { unlock(); void warm().catch(() => {}); setOn(true); }}>Turn on HandDrop</button>;
  return (
    <><pre className="debug">{eye.debug}</pre>
    <section className={stage === "idle" ? "catch" : "catch open"}>
      {stage === "idle" ? <p>HandDrop is on. {note}</p> : <>
        <h2>INCOMING HANDDROP</h2>
        {!on && stage === "waiting" && <button onClick={() => { unlock(); setOn(true); }}>Turn on camera to catch it</button>}
        {stage !== "done" && <div className={`well ${stage}`} style={{ scale: String(1 + near * 0.6), opacity: stage === "receiving" ? 0.4 + pct / 170 : 1 }}>{stage === "receiving" ? `${Math.floor(pct)}%` : ""}</div>}
        <p role="status">{note}</p>
        {stage === "waiting" && <p>{!on ? "" : eye.ready ? "Hold your fist about 30 cm from the front camera, then open it." : "Starting camera..."}</p>}
        {stage === "done" && got && <>
          {got.image && <img className="emerge" src={got.url} alt="Received file" />}
          <a className="pick" href={got.url} download={got.name}>Save</a>
          <button className="link" onClick={() => end("")}>Close</button>
        </>}
      </>}
    </section></>
  );
}
