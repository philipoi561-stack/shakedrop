"use client";
import { useEffect, useRef, useState } from "react";
import Orb, { type Mood } from "./Orb";
import { connect } from "@/lib/peer";
import { createSender } from "@/lib/transfer";
import { watchShake } from "@/lib/shake";

export default function Sender({ token }: { token: string }) {
  const [files, setFiles] = useState<File[]>([]);
  const [linked, setLinked] = useState(false);
  const [mood, setMood] = useState<Mood>("search");
  const [note, setNote] = useState("Finding your laptop.");
  const [pct, setPct] = useState(0);
  const [speed, setSpeed] = useState("");
  const [armed, setArmed] = useState(false);
  const [level, setLevel] = useState(14);
  const [sound, setSound] = useState(true);
  const dc = useRef<RTCDataChannel | null>(null);
  const tx = useRef<ReturnType<typeof createSender> | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const sendRef = useRef(() => {});

  const tone = (hz: number) => {
    const c = audio.current;
    if (!c || !sound) return;
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(hz, c.currentTime);
    o.frequency.exponentialRampToValueAtTime(hz * 2, c.currentTime + 0.25);
    g.gain.setValueAtTime(0.12, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.35);
    o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.35);
  };

  useEffect(() => {
    const close = connect(token, {
      channel: (c) => {
        dc.current = c; setLinked(true); setMood("found"); setNote("Connected to your laptop.");
        c.onmessage = (e) => tx.current?.handle(e.data);
      },
      fail: (r) => { setLinked(false); setMood((m) => (m === "done" ? m : "idle")); setNote((n) => (n.startsWith("And") ? n : r)); tx.current = null; },
    });
    return () => { close(); stop.current?.(); };
  }, [token]);

  sendRef.current = () => {
    if (!dc.current || !linked || !files.length || tx.current) return;
    navigator.vibrate?.([40, 30, 80]); tone(300);
    setMood("shake"); setNote("Accept the files on your laptop."); setPct(0); setSpeed("");
    let began = 0;
    tx.current = createSender(dc.current, files, {
      progress: (d, t) => {
        began ||= performance.now();
        const secs = (performance.now() - began) / 1000;
        setMood("send"); setNote("Sending"); setPct(t ? (d / t) * 100 : 100);
        if (secs > 0.5) setSpeed(`${(d / secs / 1e6).toFixed(1)} MB/s`);
      },
      done: () => { tx.current = null; setMood("done"); setNote("And just like that, it’s there."); setFiles([]); tone(660); navigator.vibrate?.(120); },
      fail: (r) => { tx.current = null; setMood("found"); setNote(r); },
    });
    tx.current.start();
  };

  const arm = async () => {
    audio.current ??= new AudioContext();
    stop.current?.();
    stop.current = await watchShake(level, () => sendRef.current());
    setArmed(!!stop.current);
    if (!stop.current) setNote("Motion isn’t available. Use Send now.");
  };
  const busy = mood === "shake" || mood === "send";

  return (
    <>
      <Orb mood={mood} progress={pct} />
      <p role="status">{note} {mood === "send" && speed}</p>
      <label className="pick">Select files
        <input type="file" multiple disabled={busy} onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])]); e.target.value = ""; }} />
      </label>
      <ul>{files.map((f, i) => <li key={i}><span>{f.name}</span><small>{(f.size / 1e6).toFixed(2)} MB</small>
        {!busy && <button className="quiet" onClick={() => setFiles(files.filter((_, j) => j !== i))}>Remove</button>}</li>)}</ul>
      {busy ? <button className="quiet" onClick={() => tx.current?.cancel()}>Cancel</button> : <>
        {!armed && <button onClick={arm}>Turn on shake to send</button>}
        {armed && <p>Point at your laptop and shake.</p>}
        <button className="quiet" disabled={!linked || !files.length} onClick={() => { audio.current ??= new AudioContext(); sendRef.current(); }}>Send now</button>
      </>}
      <div className="row">
        <select aria-label="Shake sensitivity" value={level} onChange={(e) => { setLevel(+e.target.value); stop.current?.(); setArmed(false); }}>
          <option value={10}>Light shake</option><option value={14}>Normal shake</option><option value={20}>Firm shake</option>
        </select>
        <label><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> Sound</label>
      </div>
    </>
  );
}
