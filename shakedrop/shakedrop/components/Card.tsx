"use client";
import { useEffect, useState } from "react";

export default function Card({ name, file, url }: { name: string; file?: File; url?: string }) {
  const [own, setOwn] = useState("");
  useEffect(() => {
    if (!file?.type.startsWith("image/")) return;
    const u = URL.createObjectURL(file);
    setOwn(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  const src = url || own;
  return (
    <div className="card">
      {src ? <img src={src} alt="" /> : <b>{name.includes(".") ? name.split(".").pop()!.slice(0, 5).toUpperCase() : "FILE"}</b>}
      <span>{name}</span>
    </div>
  );
}
