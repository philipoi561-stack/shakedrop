let ctx: AudioContext | null = null;
export const unlock = () => { ctx ??= new AudioContext(); void ctx.resume(); };
const notes = { link: [523, 784], land: [784, 1175], grab: [196, 392, 587], done: [1047, 1319, 1568, 2093], error: [330, 262] };
export function play(kind: keyof typeof notes) {
  if (!ctx || localStorage.getItem("sd-mute")) return;
  notes[kind].forEach((hz, i) => {
    const o = ctx!.createOscillator(), g = ctx!.createGain(), t = ctx!.currentTime + i * 0.09;
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.1, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    o.connect(g).connect(ctx!.destination); o.start(t); o.stop(t + 0.75);
  });
}
// Filtered noise sweeping upward, moving from left to right.
export function whoosh() {
  if (!ctx || localStorage.getItem("sd-mute")) return;
  const t = ctx.currentTime, len = 0.4, buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate);
  buf.getChannelData(0).forEach((_, i, d) => (d[i] = Math.random() * 2 - 1));
  const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner();
  src.buffer = buf; band.type = "bandpass"; band.Q.value = 1.4;
  band.frequency.setValueAtTime(300, t); band.frequency.exponentialRampToValueAtTime(3500, t + len);
  g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.12); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  pan.pan.setValueAtTime(-0.5, t); pan.pan.linearRampToValueAtTime(0.6, t + len);
  src.connect(band).connect(g).connect(pan).connect(ctx.destination); src.start(t);
}
