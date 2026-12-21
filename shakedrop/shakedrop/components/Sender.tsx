"use client";
import { useEffect, useRef, useState } from "react";
import Orb, { type Mood } from "./Orb";
import { connect } from "@/lib/peer";
import { createSender } from "@/lib/transfer";
import { watchFlick } from "@/lib/shake";
import Card, { thumbnail } from "./Card";
import { onWake } from "@/lib/wake";
import HandCatch from "./HandCatch";
import { play, unlock, whoosh } from "@/lib/sound";

export default function Sender({ token }: { token: string }) {
  const [run, setRun] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const [linked, setLinked] = useState(false);
  const [mood, setMood] = useState<Mood>("search");
  const [note, setNote] = useState("Finding your laptop.");
  const [pct, setPct] = useState(0);
  const [askMotion, setAskMotion] = useState(false);
  useEffect(() => setAskMotion(typeof DeviceMotionEvent !== "undefined" && "requestPermission" in DeviceMotionEvent), []);
  const [flying, setFlying] = useState<File[] | null>(null);
  const touch = useRef([0, 0]), thumbs = useRef(new WeakMap<File, string>());
  const dc = useRef<RTCDataChannel | null>(null), tx = useRef<ReturnType<typeof createSender> | null>(null);
  const link = useRef<ReturnType<typeof connect> | null>(null);
  const stop = useRef<(() => void) | null>(null), send = useRef(() => {});

  useEffect(() => {
    let retry = 0;
    const close = (link.current = connect(token, {
      channel: (c) => { dc.current = c; setLinked(true); setMood("found"); setNote("Connected to your laptop."); play("link"); c.onmessage = (e) => tx.current?.handle(e.data); },
      fail: (r) => {
        tx.current?.interrupt(); tx.current = null; dc.current = null; setLinked(false); setMood("search");
        if (r === "taken") return setNote("ShakeDrop is open in another tab. Use that tab, or refresh this one.");
        setNote(r);
        clearTimeout(retry); retry = window.setTimeout(() => setRun((n) => n + 1), 2000);
      },
    }));
    return () => { clearTimeout(retry); close(); };
  }, [token, run]);
  useEffect(() => () => stop.current?.(), []);
  useEffect(() => onWake(() => { if (!tx.current) link.current?.check(); }), []);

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
      fail: (r) => { tx.current = null; setFlying(null); setMood("found"); setNote(r); play("error"); },
    }, files.map((f) => thumbs.current.get(f)));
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
          onPointerDown={(e) => { touch.current = [e.clientX, e.clientY]; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { if (e.buttons && !busy) e.currentTarget.style.transform = `translate(${e.clientX - touch.current[0]}px, ${Math.min(0, e.clientY - touch.current[1])}px)`; }}
          onPointerCancel={(e) => { e.currentTarget.style.transform = ""; }}
          onPointerUp={(e) => {
            const x = e.clientX - touch.current[0], y = e.clientY - touch.current[1];
            e.currentTarget.style.transform = "";
            if (busy) return;
            if (x > 80 && x > Math.abs(y)) setFiles((l) => l.slice(1));
            else if (-y > 70) { unlock(); send.current(); }
          }}>
          {shown.slice(0, 3).map((f, i) => <Card key={i} file={f} />)}
        </div>}
      </div>
      <p role="status">{linked && files.length > 0 && !busy && mood !== "done" ? "Flick or swipe up to send. Swipe right to remove." : note}</p>
      {!busy && <label className="pick" onClick={() => { if (askMotion) unlock(); else void arm(); }}>{files.length ? `Add more (${files.length} selected)` : "Choose files"}
        <input type="file" multiple onChange={(e) => { const added = Array.from(e.target.files ?? []); added.forEach((f) => thumbnail(f).then((t) => t && thumbs.current.set(f, t))); setFiles((l) => [...l, ...added]); setMood(linked ? "found" : "search"); e.target.value = ""; }} />
      </label>}
      {askMotion && !busy && <button className="link" onClick={() => { void arm().then(() => { if (stop.current) setAskMotion(false); else setNote("Motion access is off. Swipe up to send."); }); }}>Turn on flick</button>}
      {busy && <button className="link" onClick={() => tx.current?.cancel()}>Cancel</button>}
      {linked && dc.current && <HandCatch dc={dc.current} />}
      <div className="row">
        <button className="link" onClick={() => { if (localStorage.getItem("sd-mute")) localStorage.removeItem("sd-mute"); else localStorage.setItem("sd-mute", "1"); setNote(localStorage.getItem("sd-mute") ? "Sound off" : "Sound on"); }}>Sound on/off</button>
        <button className="link" onClick={() => { localStorage.removeItem("sd-phone"); location.reload(); }}>Forget laptop</button>
      </div>
    </>
  );
}
