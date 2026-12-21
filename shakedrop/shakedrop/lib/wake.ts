// Sleeping devices leave dead connections that still look open, so reconnect on return.
export function onWake(reconnect: () => void) {
  let away = 0;
  const vis = () => { if (document.hidden) away = Date.now(); else if (away && Date.now() - away > 2000) reconnect(); };
  document.addEventListener("visibilitychange", vis);
  window.addEventListener("online", reconnect);
  return () => { document.removeEventListener("visibilitychange", vis); window.removeEventListener("online", reconnect); };
}
