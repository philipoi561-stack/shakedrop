import http from "node:http";
import next from "next";
import { attachSignalling } from "./signalling.mjs";

const app = next({ dev: process.env.NODE_ENV !== "production" });
await app.prepare();
const handle = app.getRequestHandler(), upgrade = app.getUpgradeHandler();
const server = http.createServer((q, s) => handle(q, s));
attachSignalling(server, upgrade);
const port = Number(process.env.PORT || 3000);
server.listen(port, () => console.log(`ShakeDrop on http://localhost:${port}`));
