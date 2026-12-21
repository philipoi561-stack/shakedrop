"use client";
import { useEffect, useState } from "react";
import Receiver from "@/components/Receiver";
import Sender from "@/components/Sender";
import Intro from "@/components/Intro";
import Scanner from "@/components/Scanner";

export default function Page() {
  const [token, setToken] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  useEffect(() => {
    setScan(matchMedia("(pointer: coarse)").matches);
    const read = () => {
      const t = new URLSearchParams(location.hash.slice(1)).get("t");
      if (t) { localStorage.setItem("sd-phone", t); history.replaceState(null, "", "/"); }
      setToken(localStorage.getItem("sd-phone") ?? "");
    };
    read(); addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  return (
    <main>
      <Intro />
      <h1><span className="logo" role="img" aria-label="ShakeDrop" /></h1>
      <p className="tag">Point. Shake. Drop.</p>
      {token === null ? null : token ? <Sender key={token} token={token} /> : scan ? <Scanner onToken={(t) => { localStorage.setItem("sd-phone", t); setToken(t); }} onReceive={() => setScan(false)} /> : <Receiver />}
    </main>
  );
}
