"use client";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import Orb, { type Mood } from "./Orb";
import HandSend from "./HandSend";
import { connect } from "@/lib/peer";
import { createReceiver, type Meta } from "@/lib/transfer";
import { canPick, folder, openSink } from "@/lib/save";
import { play, unlock } from "@/lib/sound";
import { onWake } from "@/lib/wake";

type Item = { id: number; kind: string; thumb?: string; url?: string; done?: boolean; gone?: boolean };
let nextId = 0;

export default function Receiver() {
  const [run, setRun] = useState(0);
  const [qr, setQr] = useState("");
  const [mood, setMood] = useState<Mood>("search");
  const [note, setNote] = useState("");
  const [ask, setAsk] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [pct, setPct] = useState(0);
  const [ready, setReady] = useState(true);
  const rx = useRef<ReturnType<typeof createReceiver> | null>(null);
  const busy = useRef(false);
  const link = useRef<ReturnType<typeof connect> | null>(null);
  const [channel, setChannel] = useState<RTCDataChannel | null>(null);

  const drop = () => { busy.current = false; setAsk(false); setItems((l) => l.filter((i) => i.done)); };
  const land = (url?: string) => {
    const id = nextId;
    setItems((l) => {
      const at = l.findIndex((i) => !i.done);
      if (at < 0) return l;
      const landed = l[at].id;
      setTimeout(() => setItems((x) => x.map((i) => (i.id === landed ? { ...i, gone: true } : i))), 4400);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== landed)), 5100);
      return l.map((i, n) => (n === at ? { ...i, url, done: true } : i));
    });
    return id;
  };

  useEffect(() => { if (canPick()) folder(false).then((d) => setReady(!!d)); }, []);
  useEffect(() => onWake(() => { if (!busy.current) link.current?.check(); }), []);
  useEffect(() => {
    let retry = 0;
    const trusted = () => !!localStorage.getItem("sd-trust");
    const lost = (r?: string) => { if (r === "taken") { setChannel(null); rx.current?.close(); drop(); setMood("idle"); setNote("ShakeDrop is open in another tab. Use that tab, or refresh this one."); return; } setChannel(null); rx.current?.close(); drop(); setMood("search"); setNote("Reconnecting to your phone."); clearTimeout(retry); retry = window.setTimeout(() => setRun((n) => n + 1), 2000); };
    drop(); setMood("search");
    setNote(trusted() ? "Waiting for your phone." : "Scan once with your phone’s camera.");
    const close = (link.current = connect(null, {
      room: async (t) => { localStorage.setItem("sd-host", t); setQr(trusted() ? "" : await QRCode.toDataURL(`${location.origin}/#t=${t}`, { width: 440, margin: 2 })); },
      fail: lost,
      channel: (dc) => {
        setChannel(dc); setQr(""); setMood("found"); setNote("Phone connected."); play("link");
        dc.onmessage = (e) => {
          if (typeof e.data === "string" && e.data.includes('"FILE_OFFER"')) {
            rx.current = createReceiver((s) => dc.readyState === "open" && dc.send(s), openSink, {
              offer: (files: Meta[]) => {
                busy.current = true; setPct(0); play("land");
                setItems((l) => [...l.filter((i) => i.done), ...files.map((f) => ({
                  id: ++nextId,
                  kind: f.name.includes(".") ? f.name.split(".").pop()!.slice(0, 5).toUpperCase() : "FILE",
                  thumb: typeof f.thumb === "string" && f.thumb.startsWith("data:image/jpeg;base64,") ? f.thumb : undefined,
                }))]);
                if (trusted()) { rx.current!.accept(); setMood("send"); setNote("Receiving"); } else setAsk(true);
              },
              progress: (d, t) => setPct(t ? (d / t) * 100 : 100),
              file: (_, url) => { land(url); },
              done: () => { busy.current = false; setMood("done"); setNote("And just like that, it’s there."); play("done"); setTimeout(() => setMood((m) => (m === "done" ? "found" : m)), 5000); },
              fail: (r) => { drop(); setMood("found"); setNote(r); play("error"); },
            });
          }
          rx.current?.handle(e.data);
        };
      },
    }, localStorage.getItem("sd-host") ?? undefined));
    return () => { clearTimeout(retry); close(); };
  }, [run]);

  const current = items.findIndex((i) => !i.done);
  const shown = items.filter((i, n) => i.done || n === current).slice(-4);
  return (
    <div className={shown.length ? "deck live" : "deck"}>
      <div className="floor" />
      <div className="core"><Orb mood={mood === "send" ? "found" : mood} /></div>
      {qr && <img className="qr" src={qr} alt="Pairing QR code" />}
      <div className="bay">
        {shown.map((i) => (
          <div key={i.id} className={`holo${i.done ? " done" : ""}${i.gone ? " gone" : ""}`}>
            <div className="pic" style={{ filter: i.done ? "none" : `blur(${26 - pct * 0.2}px)` }}>
              {i.url || i.thumb ? <img src={i.url || i.thumb} alt="Received preview" /> : <b>{i.kind}</b>}
            </div>
            {!i.done && !ask && <strong>{Math.floor(pct)}<small>%</small></strong>}
          </div>
        ))}
      </div>
      {channel && !ask && typeof localStorage !== "undefined" && localStorage.getItem("sd-trust")
        ? <HandSend dc={channel} />
        : <aside className="handsend"><button disabled>Send to phone</button><p>{channel ? "Flick one file to this laptop and tap Trust and save first." : "Connect your phone first."}</p></aside>}
      <div className="hud">
        <p role="status">{note}</p>
        {ask && <><p>Trust this phone? Future files will save without asking.</p>
          <div className="row">
            <button onClick={async () => { unlock(); if (canPick()) setReady(!!(await folder(true).catch(() => null))); localStorage.setItem("sd-trust", "1"); rx.current?.accept(); setAsk(false); setMood("send"); setNote("Receiving"); }}>Trust and save</button>
            <button className="quiet" onClick={() => { rx.current?.reject(); drop(); }}>Decline</button>
          </div></>}
        {!ready && !ask && <button onClick={async () => { unlock(); setReady(!!(await folder(true).catch(() => null))); }}>Choose where to save</button>}
        <button className="link" onClick={() => { localStorage.removeItem("sd-trust"); localStorage.removeItem("sd-host"); setRun(run + 1); }}>Forget phone</button>
      </div>
    </div>
  );
}
