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

## Limits
- Received files are held in memory: 1 GB per drop.
- Anyone who sees the QR code can claim it first; nothing is saved without Accept.
- No resume after a disconnect. Keep the phone screen on.

## Two-device checks (not yet done)
Android Chrome and iPhone Safari to Windows and macOS: scan, allow motion, shake, accept,
decline, cancel, lock the phone mid-transfer, try a large file.

## Not built yet
In-app camera scanner, Tailwind, Motion, monorepo split, particles, device settings,
history, trusted devices, save-location picker, PostgreSQL, Capacitor, Playwright.
