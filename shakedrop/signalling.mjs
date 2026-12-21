// Relays pairing and WebRTC setup only. The 64 KB cap and type allow-list keep files out.
import { WebSocketServer } from "ws";
import { randomBytes } from "node:crypto";

export function attachSignalling(server, fallback, ttl = 5 * 60_000) {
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
      if (++count > 300) return ws.close();
      let m;
      try { m = JSON.parse(raw); } catch { return ws.close(); }
      if (m?.type === "create" && !role) {
        role = "receiver";
        token = randomBytes(16).toString("base64url");
        const timer = setTimeout(() => { send(ws, { type: "error", reason: "expired" }); rooms.delete(token); }, ttl);
        rooms.set(token, { receiver: ws, timer });
        send(ws, { type: "created", token });
      } else if (m?.type === "join" && !role) {
        const room = rooms.get(m.token);
        if (!room || room.sender) return send(ws, { type: "error", reason: "invalid" });
        role = "sender"; token = m.token; room.sender = ws;
        clearTimeout(room.timer);
        send(room.receiver, { type: "peer", label: String(m.label ?? "Phone").slice(0, 40) });
        send(ws, { type: "joined" });
      } else if (m?.type === "signal" && role) {
        const room = rooms.get(token);
        send(role === "sender" ? room?.receiver : room?.sender, { type: "signal", data: m.data });
      }
    });
    ws.on("close", () => {
      const room = rooms.get(token);
      if (!room) return;
      clearTimeout(room.timer);
      rooms.delete(token);
      send(role === "sender" ? room.receiver : room.sender, { type: "left" });
    });
  });
  return { wss, rooms };
}
