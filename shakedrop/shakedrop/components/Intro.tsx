"use client";
import { useEffect, useState } from "react";

export default function Intro() {
  const [show, setShow] = useState(true);
  const close = () => { sessionStorage.setItem("sd-intro", "1"); setShow(false); };
  useEffect(() => {
    if (sessionStorage.getItem("sd-intro")) return setShow(false);
    const t = setTimeout(close, 3800);
    return () => clearTimeout(t);
  }, []);
  if (!show) return null;
  return (
    <button className="intro" onClick={close}>
      <span className="logo" role="img" aria-label="ShakeDrop" />
      <span>Flick a file from your phone to your laptop. Send one back with a click or a grab. Files go straight between your devices.</span>
      <small>Tap to skip</small>
    </button>
  );
}
