"use client";
import { useEffect, useState } from "react";

export default function Card({ file }: { file: File }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!file.type.startsWith("image/")) return setSrc("");
    const u = URL.createObjectURL(file);
    setSrc(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return (
    <div className="card">
      {src ? <img src={src} alt="Selected file" /> : <b>{file.name.includes(".") ? file.name.split(".").pop()!.slice(0, 5).toUpperCase() : "FILE"}</b>}
    </div>
  );
}

export async function thumbnail(file: File) {
  if (!file.type.startsWith("image/")) return undefined;
  try {
    const img = await createImageBitmap(file), c = document.createElement("canvas");
    const k = 96 / Math.max(img.width, img.height);
    c.width = img.width * k; c.height = img.height * k;
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    return c.toDataURL("image/jpeg", 0.6);
  } catch { return undefined; }
}
