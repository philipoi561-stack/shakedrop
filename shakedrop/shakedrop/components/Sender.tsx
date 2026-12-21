"use client";
import { useEffect, useRef, useState } from "react";
import Orb, { type Mood } from "./Orb";
import { connect } from "@/lib/peer";
import { createSender } from "@/lib/transfer";
import { watchShake } from "@/lib/shake";
import { play, unlock } from "@/lib/sound";

export default function Sender({ token }: { token: string }) {
  const [run, setRun] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const [linked, setLinked] = useState(false);
  const [mood, setMood] = useState<Mood>("search");
  const [note, setNote] = useState("Finding your laptop.");
  const [pct, setPct] = useState(0);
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
    navigator.vibrate?.([30, 30, 70]); play("shake"); setMood("shake"); setPct(0); setNote("Sending");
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
  const arm = async () => { unlock(); stop.current ??= await watchShake(() => send.current()); };
  const busy = mood === "shake" || mood === "send";

  return (
    <>
      <Orb mood={mood} progress={pct} />
      <p role="status">{note}</p>
      <ul>{files.map((f, i) => <li key={i}>{f.name}</li>)}</ul>
      {!busy && <label className="pick" onClick={arm}>Choose files
        <input type="file" multiple onChange={(e) => { setFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      </label>}
      {linked && files.length > 0 && !busy && <><p>Point at your laptop and shake.</p><button className="link" onClick={() => { unlock(); send.current(); }}>Send without shaking</button></>}
      {busy && <button className="link" onClick={() => tx.current?.cancel()}>Cancel</button>}
      <div className="row">
        <button className="link" onClick={() => { if (localStorage.getItem("sd-mute")) localStorage.removeItem("sd-mute"); else localStorage.setItem("sd-mute", "1"); }}>Sound on/off</button>
        <button className="link" onClick={() => { localStorage.removeItem("sd-phone"); location.reload(); }}>Forget laptop</button>
      </div>
    </>
  );
}
