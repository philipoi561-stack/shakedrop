"use client";
import { useEffect, useRef, useState } from "react";
import Orb, { type Mood } from "./Orb";
import { connect } from "@/lib/peer";
import { createSender } from "@/lib/transfer";
import { watchFlick } from "@/lib/shake";
import Card from "./Card";
import { play, unlock, whoosh } from "@/lib/sound";

export default function Sender({ token }: { token: string }) {
  const [run, setRun] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const [linked, setLinked] = useState(false);
  const [mood, setMood] = useState<Mood>("search");
  const [note, setNote] = useState("Finding your laptop.");
  const [pct, setPct] = useState(0);
  const [flying, setFlying] = useState<File[] | null>(null);
  const touch = useRef(0);
  const dc = useRef<RTCDataChannel | null>(null), tx = useRef<ReturnType<typeof createSender> | null>(null);
  const stop = useRef<(() => void) | null>(null), send = useRef(() => {});

  useEffect(() => {
    let retry = 0;
    const close = connect(token, {
      channel: (c) => { dc.current = c; setLinked(true); setMood("found"); setNote("Connected to your laptop."); play("link"); c.onmessage = (e) => tx.current?.handle(e.data); },
      fail: (r) => {
        tx.current?.cancel(); tx.current = null; dc.current = null; setLinked(false); setMood("search"); setNote(r);
        clearTimeout(retry); retry = window.setTimeout(() => setRun((n) => n + 1), 2000);
      },
    });
    return () => { clearTimeout(retry); close(); };
  }, [token, run]);
  useEffect(() => () => stop.current?.(), []);

  send.current = () => {
    if (!dc.current || !files.length || tx.current) return;
    navigator.vibrate?.([30, 30, 70]); whoosh(); setFlying(files); setMood("shake"); setPct(0); setNote("Sending");
    const began = performance.now();
    tx.current = createSender(dc.current, files, {
      progress: (d, t) => {
        const s = (performance.now() - began) / 1000;
        setMood("send"); setPct(t ? (d / t) * 100 : 100);
        if (s > 1 && d) setNote(`${(d / s / 1e6).toFixed(1)} MB/s, about ${Math.ceil(((t - d) * s) / d)}s left`);
      },
      done: () => { tx.current = null; setMood("done"); setNote("And just like that, it’s there."); setFiles([]); play("done"); navigator.vibrate?.(120); },
      fail: (r) => { tx.current = null; setMood("found"); setNote(r); play("error"); },
    });
    tx.current.start();
  };
  const arm = async () => { unlock(); stop.current ??= await watchFlick(() => send.current()); };
  const busy = mood === "shake" || mood === "send";

  const shown = flying ?? (busy ? [] : files);
  return (
    <>
      <p className={linked ? "status on" : "status"}>{linked ? "Laptop connected" : "Looking for your laptop"}</p>
      <div className="stage">
        <Orb mood={mood} progress={pct} />
        {shown.length > 0 && <div className={flying ? "stack throw" : "stack"}
          onAnimationEnd={(e) => e.animationName === "throw" && setFlying(null)}
          onPointerDown={(e) => { touch.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerUp={(e) => { if (touch.current - e.clientY > 70) { unlock(); send.current(); } }}>
          {shown.slice(0, 3).map((f, i) => <Card key={i} name={f.name} file={f} />)}
        </div>}
      </div>
      <p role="status">{linked && files.length > 0 && !busy && mood !== "done" ? "Flick or swipe up to send" : note}</p>
      {!busy && <label className="pick" onClick={arm}>{files.length ? `${files.length} selected, change` : "Choose files"}
        <input type="file" multiple onChange={(e) => { setFiles(Array.from(e.target.files ?? [])); setMood(linked ? "found" : "search"); e.target.value = ""; }} />
      </label>}
      {busy && <button className="link" onClick={() => tx.current?.cancel()}>Cancel</button>}
      <div className="row">
        <button className="link" onClick={() => { if (localStorage.getItem("sd-mute")) localStorage.removeItem("sd-mute"); else localStorage.setItem("sd-mute", "1"); setNote(localStorage.getItem("sd-mute") ? "Sound off" : "Sound on"); }}>Sound on/off</button>
        <button className="link" onClick={() => { localStorage.removeItem("sd-phone"); location.reload(); }}>Forget laptop</button>
      </div>
    </>
  );
}
