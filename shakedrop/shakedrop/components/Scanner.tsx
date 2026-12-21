"use client";
import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

// Accept only codes made by this ShakeDrop site.
function readCode(text: string) {
  try {
    const u = new URL(text);
    return u.origin === location.origin ? new URLSearchParams(u.hash.slice(1)).get("t") : null;
  } catch { return null; }
}

export default function Scanner({ onToken, onReceive }: { onToken: (t: string) => void; onReceive: () => void }) {
  const [on, setOn] = useState(false);
  const [note, setNote] = useState("Open ShakeDrop on your laptop, then scan its code.");
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!on) return;
    let stop = false, timer = 0, stream: MediaStream | undefined;
    const canvas = document.createElement("canvas"), c = canvas.getContext("2d", { willReadFrequently: true })!;
    const tick = () => {
      const v = video.current;
      if (stop || !v) return;
      if (v.videoWidth) {
        canvas.width = 640; canvas.height = (640 * v.videoHeight) / v.videoWidth;
        c.drawImage(v, 0, 0, canvas.width, canvas.height);
        const found = jsQR(c.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
        if (found) {
          const t = readCode(found.data);
          if (t) { navigator.vibrate?.(80); return onToken(t); }
          setNote("That isn’t your ShakeDrop code.");
        }
      }
      timer = window.setTimeout(tick, 150);
    };
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }).then(async (s) => {
      stream = s;
      if (stop || !video.current) return s.getTracks().forEach((t) => t.stop());
      video.current.srcObject = s;
      await video.current.play();
      tick();
    }).catch(() => { setOn(false); setNote("Camera blocked. Allow camera access, then try again."); });
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [on]);

  return (
    <>
      <p role="status">{note}</p>
      {on && <video ref={video} className="scan" playsInline muted />}
      <button onClick={() => setOn(!on)}>{on ? "Stop scanning" : "Scan laptop code"}</button>
      <button className="link" onClick={onReceive}>Use this device as the receiver</button>
    </>
  );
}
