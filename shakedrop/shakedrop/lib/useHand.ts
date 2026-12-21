import { useEffect, useRef, useState } from "react";
import { readHand, type Hand } from "./hand";

const CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

async function load() {
  const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
  const files = await FilesetResolver.forVisionTasks(CDN);
  const make = (delegate: "GPU" | "CPU") => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: "VIDEO", numHands: 1,
    minHandDetectionConfidence: 0.4, minTrackingConfidence: 0.4,
  });
  return make("GPU").catch(() => make("CPU"));
}
// Loaded once per page and kept warm between gestures.
let cached: ReturnType<typeof load> | null = null;
export const warm = () => (cached ??= load().catch((e) => { cached = null; throw e; }));

// Runs on this device only. No frame is shown or sent.
export function useHand(active: boolean, onHand: (h: Hand | null) => void, onError: (m: string) => void) {
  const cb = useRef(onHand); cb.current = onHand;
  const [info, setInfo] = useState({ ready: false, debug: "" });
  useEffect(() => {
    if (!active) return;
    let stop = false, timer = 0, stream: MediaStream | undefined;
    const debug = new URLSearchParams(location.search).has("debug");
    (async () => {
      const [model, camera] = await Promise.all([warm(), navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 480 }, frameRate: { ideal: 30 } } })]);
      stream = camera;
      if (stop) return camera.getTracks().forEach((t) => t.stop());
      const video = Object.assign(document.createElement("video"), { srcObject: camera, muted: true, playsInline: true });
      await video.play();
      let last = -1, shown = performance.now(), frames = 0;
      const tick = () => {
        if (stop) return;
        const start = performance.now();
        if (video.currentTime !== last && video.videoWidth) {
          last = video.currentTime;
          const p = model.detectForVideo(video, start).landmarks[0];
          const hand = p ? readHand(p, video.videoWidth / video.videoHeight) : null;
          cb.current(hand);
          frames++;
          setInfo((i) => (i.ready ? i : { ...i, ready: true }));
          if (debug && start - shown > 500) {
            const text = `${Math.round((frames * 1000) / (start - shown))} fps, ${Math.round(performance.now() - start)} ms, ${video.videoWidth}x${video.videoHeight}, ${hand ? `${hand.pose ?? "unsure"} x${hand.x.toFixed(2)} y${hand.y.toFixed(2)} size ${hand.size.toFixed(2)}` : "no hand"}`;
            shown = start; frames = 0; setInfo({ ready: true, debug: text });
          }
        }
        timer = window.setTimeout(tick, Math.max(5, 33 - (performance.now() - start)));
      };
      tick();
    })().catch(() => onError("Camera or hand model unavailable. Check camera access and internet."));
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); setInfo({ ready: false, debug: "" }); };
  }, [active]);
  return info;
}
