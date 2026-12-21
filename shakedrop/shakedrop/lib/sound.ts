let ctx: AudioContext | null = null;
export const unlock = () => { ctx ??= new AudioContext(); void ctx.resume(); };
const notes = { link: [523, 784], shake: [330, 494, 740, 1109], done: [1047, 1319, 1568, 2093], error: [330, 262] };
export function play(kind: keyof typeof notes) {
  if (!ctx || localStorage.getItem("sd-mute")) return;
  notes[kind].forEach((hz, i) => {
    const o = ctx!.createOscillator(), g = ctx!.createGain(), t = ctx!.currentTime + i * (kind === "shake" ? 0.045 : 0.09);
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.1, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    o.connect(g).connect(ctx!.destination); o.start(t); o.stop(t + 0.75);
  });
}
