"use client";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import Orb from "./Orb";
import { connect } from "@/lib/peer";
import { createReceiver, type Meta } from "@/lib/transfer";

export default function Receiver() {
  const [run, setRun] = useState(0);
  const [qr, setQr] = useState("");
  const [status, setStatus] = useState("Scan this with your phone’s camera.");
  const [stage, setStage] = useState<"wait" | "linked" | "offer" | "move" | "done" | "error">("wait");
  const [files, setFiles] = useState<Meta[]>([]);
  const [got, setGot] = useState<{ name: string; url: string }[]>([]);
  const [pct, setPct] = useState(0);
  const rx = useRef<ReturnType<typeof createReceiver> | null>(null);

  useEffect(() => {
    let ended = false;
    setStage("wait"); setQr(""); setFiles([]); setPct(0); setStatus("Scan this with your phone’s camera.");
    const fail = (r: string) => { if (!ended) { ended = true; setStage("error"); setStatus(r); } };
    const close = connect(null, {
      room: async (t) => setQr(await QRCode.toDataURL(`${location.origin}/#t=${t}`, { width: 440, margin: 2 })),
      peer: (label) => { setStage("linked"); setStatus(`${label} is connecting.`); },
      fail,
      channel: (dc) => {
        setStatus("Phone connected. Waiting for files.");
        rx.current = createReceiver((s) => dc.readyState === "open" && dc.send(s), {
          offer: (f) => { setFiles(f); setStage("offer"); setStatus("Your phone wants to send these."); },
          progress: (d, t) => setPct(t ? (d / t) * 100 : 100),
          file: (m, blob) => setGot((g) => [...g, { name: m.name, url: URL.createObjectURL(blob) }]),
          done: () => { ended = true; setStage("done"); setStatus("And just like that, it’s there."); },
          fail,
        });
        dc.onmessage = (e) => rx.current?.handle(e.data);
      },
    });
    return () => { ended = true; close(); };
  }, [run]);

  return (
    <>
      <Orb mood={({ wait: "search", linked: "found", offer: "found", move: "send", done: "done", error: "idle" } as const)[stage]} progress={pct} />
      <p role="status">{status}</p>
      {stage === "wait" && qr && <img className="qr" src={qr} alt="Pairing QR code" />}
      {(stage === "offer" || stage === "move") && <ul>{files.map((f, i) => <li key={i}><span>{f.name}</span><small>{(f.size / 1e6).toFixed(2)} MB</small></li>)}</ul>}
      {stage === "offer" && <div className="row">
        <button onClick={() => { rx.current?.accept(); setStage("move"); setStatus("Receiving"); }}>Accept</button>
        <button className="quiet" onClick={() => { rx.current?.reject(); setRun(run + 1); }}>Decline</button>
      </div>}
      {stage === "move" && <button className="quiet" onClick={() => rx.current?.cancel()}>Cancel</button>}
      {got.length > 0 && <ul>{got.map((f) => <li key={f.url}><span>{f.name}</span><a href={f.url} download={f.name}>Download</a></li>)}</ul>}
      {(stage === "done" || stage === "error") && <button onClick={() => setRun(run + 1)}>Receive more</button>}
    </>
  );
}
