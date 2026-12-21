# ShakeDrop

    npm install
    npm test
    npm run build && npm start

Phones only allow motion sensors and Web Crypto on HTTPS, so open a tunnel:

    cloudflared tunnel --url http://localhost:3000

Open the https address on the laptop, then scan its code with the phone camera.

## How it works
The server (signalling.mjs) relays only pairing and WebRTC setup. Files go over an encrypted
DataChannel in 16 KB chunks and are checked with SHA-256. There is no TURN relay.

## Behaviour
Pair once. After "Trust and save", files save to the ShakeDrop folder (Chrome or Edge).
Other browsers hold the file in memory and download it. Both pages must be open, and it needs internet.
