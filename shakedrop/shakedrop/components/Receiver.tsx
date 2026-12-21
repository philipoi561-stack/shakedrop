"use client";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import Orb, { type Mood } from "./Orb";
import Card from "./Card";
import { connect } from "@/lib/peer";
import { createReceiver, type Meta } from "@/lib/transfer";
import { canPick, folder, openSink } from "@/lib/save";
import { play, unlock } from "@/lib/sound";

export default function Receiver() {
  const [run, setRun] = useState(0);
  const [qr, setQr] = useState("");
  const [mood, setMood] = useState<Mood>("search");
  const [note, setNote] = useState("");
  const [ask, setAsk] = useState<Meta[] | null>(null);
  const [saved, setSaved] = useState<{ name: string; url?: string }[]>([]);
  const [pct, setPct] = useState(0);
  const [coming, setComing] = useState<Meta[]>([]);
  const [ready, setReady] = useState(true);
  const rx = useRef<ReturnType<typeof createReceiver> | null>(null);

  useEffect(() => { if (canPick()) folder(false).then((d) => setReady(!!d)); }, []);
  useEffect(() => {
    let retry = 0;
    const trusted = () => !!localStorage.getItem("sd-trust");
    const lost = () => { rx.current?.close(); setMood("search"); setAsk(null); setComing([]); clearTimeout(retry); retry = window.setTimeout(() => setRun((n) => n + 1), 2000); };
    setNote(trusted() ? "Waiting for your phone." : "Scan once with your phone’s camera.");
    const close = connect(null, {
      room: async (t) => { localStorage.setItem("sd-host", t); setQr(trusted() ? "" : await QRCode.toDataURL(`${location.origin}/#t=${t}`, { width: 440, margin: 2 })); },
      fail: lost,
      channel: (dc) => {
        setQr(""); setMood("found"); setNote("Phone connected."); play("link");
        dc.onmessage = (e) => {
          if (typeof e.data === "string" && e.data.includes('"FILE_OFFER"')) {
            rx.current = createReceiver((s) => dc.readyState === "open" && dc.send(s), openSink, {
              offer: (f) => {
                setPct(0); setComing(f); play("land");
                if (trusted()) { rx.current!.accept(); setMood("send"); setNote("Receiving"); } else setAsk(f);
              },
              progress: (d, t) => setPct(t ? (d / t) * 100 : 100),
              file: (m, url) => { setComing((c) => c.slice(1)); setSaved((s) => [{ name: m.name, url }, ...s].slice(0, 12)); },
              done: () => { setMood("done"); setNote("And just like that, it’s there."); play("done"); },
              fail: (r) => { setMood("found"); setNote(r); setAsk(null); setComing([]); play("error"); },
            });
          }
          rx.current?.handle(e.data);
        };
      },
    }, localStorage.getItem("sd-host") ?? undefined);
    return () => { clearTimeout(retry); close(); };
  }, [run]);

  return (
    <>
      <Orb mood={mood} progress={pct} />
      <p role="status">{note}</p>
      {qr && <img className="qr" src={qr} alt="Pairing QR code" />}
      {!ready && <button onClick={async () => { unlock(); setReady(!!(await folder(true).catch(() => null))); }}>Choose where to save</button>}
      {ask && <><p>Trust this phone? Future files will save without asking.</p>
        <div className="row">
          <button onClick={async () => { unlock(); if (canPick()) setReady(!!(await folder(true).catch(() => null))); localStorage.setItem("sd-trust", "1"); rx.current?.accept(); setAsk(null); setMood("send"); setNote("Receiving"); }}>Trust and save</button>
          <button className="quiet" onClick={() => { rx.current?.reject(); setAsk(null); setComing([]); }}>Decline</button>
        </div></>}
      {coming.length > 0 && <div className="incoming" style={{ opacity: 0.25 + pct / 160, filter: `blur(${(100 - pct) / 12}px)` }}><Card name={coming[0].name} /></div>}
      <div className="landed">{saved.map((f, i) => <Card key={saved.length - i} name={f.name} url={f.url} />)}</div>
      <button className="link" onClick={() => { localStorage.removeItem("sd-trust"); localStorage.removeItem("sd-host"); setRun(run + 1); }}>Forget phone</button>
    </>
  );
}
