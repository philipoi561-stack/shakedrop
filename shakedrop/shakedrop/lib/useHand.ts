import { useEffect, useRef } from "react";
import { readHand, type Hand } from "./hand";

const CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

// Runs on this device only. The video element is never shown and no frame leaves it.
export function useHand(active: boolean, onHand: (h: Hand | null) => void, onError: (m: string) => void) {
  const cb = useRef(onHand); cb.current = onHand;
  useEffect(() => {
    if (!active) return;
    let stop = false, timer = 0, stream: MediaStream | undefined, close = () => {};
    (async () => {
      const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 640 } });
      const model = await HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(CDN), { baseOptions: { modelAssetPath: MODEL }, runningMode: "VIDEO", numHands: 1 });
      close = () => model.close();
      if (stop) { close(); stream.getTracks().forEach((t) => t.stop()); return; }
      const video = Object.assign(document.createElement("video"), { srcObject: stream, muted: true, playsInline: true });
      await video.play();
      const tick = () => {
        if (stop) return;
        const p = model.detectForVideo(video, performance.now()).landmarks[0];
        cb.current(p ? readHand(p) : null);
        timer = window.setTimeout(tick, 66);
      };
      tick();
    })().catch(() => onError("Camera unavailable. Allow camera access and try again."));
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); close(); };
  }, [active]);
}
