# ShakeDrop

    npm install
    npm test
    npm run build && npm start

Phones only allow motion sensors and Web Crypto on HTTPS, so open a tunnel:

    cloudflared tunnel --url http://localhost:3000

Open the https address on the laptop, then scan its code with the phone camera.

## How it works
The server (signalling.mjs) relays only pairing and WebRTC setup. Files go over an encrypted
DataChannel in 16 KB messages and are checked with SHA-256. There is no TURN relay.

## Behaviour
Pair once. After "Trust and save", files save to the ShakeDrop folder (Chrome or Edge).
Without folder access, files are written to browser storage (OPFS), then downloaded or saved with a tap.
Stored copies older than 24 hours are removed at the next such transfer.
Both pages must stay open, and it needs internet (pairing, STUN, hand model).

## Resume and errors
Sending the same file again after a dropped link continues from the stored part (not when the
laptop saves straight into a folder). A silent transfer ends with an error after 45 seconds.
For timestamped transfer logs run localStorage.setItem("sd-debug", "1") in the console.
After updating, reload both devices.

## Not yet verified
Real phones (Android, iPhone), real Wi-Fi, camera handoff, files over 500 MB.
