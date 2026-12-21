"use client";
import { useEffect, useState } from "react";
import Receiver from "@/components/Receiver";
import Sender from "@/components/Sender";

export default function Page() {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setToken(new URLSearchParams(location.hash.slice(1)).get("t") ?? "");
    read(); addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  return (
    <main>
      <h1>ShakeDrop</h1>
      <p className="tag">Point. Shake. Drop.</p>
      {token === null ? null : token ? <Sender key={token} token={token} /> : <Receiver />}
    </main>
  );
}
