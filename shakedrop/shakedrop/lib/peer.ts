type On = {
  room?: (token: string) => void;
  peer?: (label: string) => void;
  channel: (dc: RTCDataChannel) => void;
  fail: (reason: string) => void;
};

export function connect(token: string | null, on: On, host?: string) {
  const ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/ws`);
  const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
  const signal = (data: object) => ws.readyState === 1 && ws.send(JSON.stringify({ type: "signal", data }));
  let queue = Promise.resolve(), open = false, closed = false, deadline = 0;
  const expect = () => { deadline = window.setTimeout(() => !open && fail("Reconnecting."), 12_000); };
  const fail = (r: string) => { if (!closed) on.fail(r); };
  const use = (dc: RTCDataChannel) => {
    dc.binaryType = "arraybuffer";
    dc.onopen = () => { open = true; on.channel(dc); };
    dc.onclose = () => fail("The other device disconnected.");
  };
  pc.onicecandidate = (e) => e.candidate && signal({ candidate: e.candidate });
  pc.ondatachannel = (e) => use(e.channel);
  pc.onconnectionstatechange = () => pc.connectionState === "failed" &&
    fail("No direct connection. Put both devices on the same Wi-Fi and try again.");
  ws.onopen = () => ws.send(JSON.stringify(token ? { type: "join", token } : { type: "create", token: host }));
  ws.onclose = () => { if (!open) fail("Reconnecting."); };
  ws.onerror = () => fail("Can’t reach the pairing server.");
  ws.onmessage = (e) => {
    queue = queue.then(async () => {
      const m = JSON.parse(e.data);
      if (m.type === "created") on.room?.(m.token);
      else if (m.type === "peer") { if (open) fail("Reconnecting."); else expect(); }
      else if (m.type === "joined") {
        expect();
        use(pc.createDataChannel("files"));
        await pc.setLocalDescription();
        signal({ description: pc.localDescription! });
      } else if (m.type === "signal" && m.data.description) {
        await pc.setRemoteDescription(m.data.description);
        if (m.data.description.type === "offer") {
          await pc.setLocalDescription();
          signal({ description: pc.localDescription! });
        }
      } else if (m.type === "signal") await pc.addIceCandidate(m.data.candidate);
      else if (m.type === "error") fail("Open ShakeDrop on your laptop.");
      else if (m.type === "left" && !open) fail("The other device left.");
    }).catch(() => fail("Pairing failed. Scan a new code."));
  };
  const ping = setInterval(() => ws.readyState === 1 && ws.send('{"type":"ping"}'), 30_000);
  return () => { closed = true; clearInterval(ping); clearTimeout(deadline); ws.close(); pc.close(); };
}
