// Relays pairing and WebRTC setup only. The 64 KB cap and type allow-list keep files out.
import { WebSocketServer } from "ws";
import { randomBytes } from "node:crypto";

export function attachSignalling(server, fallback) {
  const rooms = new Map();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  server.on("upgrade", (req, sock, head) => {
    if (req.url !== "/ws") return fallback ? fallback(req, sock, head) : sock.destroy();
    wss.handleUpgrade(req, sock, head, (ws) => wss.emit("connection", ws));
  });
  wss.on("connection", (ws) => {
    let token, role, count = 0;
    const send = (to, m) => to?.readyState === 1 && to.send(JSON.stringify(m));
    ws.on("error", () => ws.close());
    ws.on("message", (raw) => {
      if (String(raw) === '{"type":"ping"}') return;
      if (++count > 300) return ws.close();
      let m;
      try { m = JSON.parse(raw); } catch { return ws.close(); }
      if (m?.type === "create" && !role) {
        role = "receiver";
        token = /^[\w-]{22}$/.test(m.token) ? m.token : randomBytes(16).toString("base64url");
        const old = rooms.get(token);
        send(old?.sender, { type: "left" }); // or the phone waits forever
        old?.receiver.close(4001);
        rooms.set(token, { receiver: ws });
        send(ws, { type: "created", token });
      } else if (m?.type === "join" && !role) {
        const room = rooms.get(m.token);
        if (!room) return send(ws, { type: "error", reason: "offline" });
        role = "sender"; token = m.token; room.sender?.close(4001); room.sender = ws;
        send(room.receiver, { type: "peer" });
        send(ws, { type: "joined" });
      } else if (m?.type === "signal" && role) {
        const room = rooms.get(token);
        send(role === "sender" ? room?.receiver : room?.sender, { type: "signal", data: m.data });
      }
    });
    ws.on("close", () => {
      const room = rooms.get(token);
      if (!room || room[role] !== ws) return;
      if (role === "receiver") { rooms.delete(token); send(room.sender, { type: "left" }); }
      else { room.sender = undefined; send(room.receiver, { type: "left" }); }
    });
  });
  return { wss, rooms };
}
