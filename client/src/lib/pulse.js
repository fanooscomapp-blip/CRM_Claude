// One light question to the server every few seconds while the app is on screen: "did anything arrive?".
// Pages listen for the number they care about and reload only when it moves, so nothing is re-fetched on a
// blind timer and a hidden tab asks nothing at all.
import { useEffect, useRef } from 'react';
import { api, getToken } from './api.js';

const EVERY = 10000;
const listeners = new Set();
let last = null;
let timer = null;
let on = false; // only a signed-in company user has anything to ask about
export const pulseEnable = (yes) => { on = Boolean(yes); if (!on) last = null; else ask(); };

async function ask() {
  if (!on || document.hidden || !getToken()) return;
  let now;
  try { now = await api('/pulse'); } catch { return; } // offline or signed out: try again next time
  const moved = last ? Object.keys(now).filter((k) => now[k] !== last[k]) : [];
  last = now;
  listeners.forEach((fn) => fn(now, moved));
}
const onShow = () => { if (!document.hidden) ask(); };

function listen(fn) {
  listeners.add(fn);
  if (!timer) { timer = setInterval(ask, EVERY); document.addEventListener('visibilitychange', onShow); window.addEventListener('focus', onShow); ask(); }
  else if (last) fn(last, []);
  return () => {
    listeners.delete(fn);
    if (!listeners.size) { clearInterval(timer); timer = null; last = null; document.removeEventListener('visibilitychange', onShow); window.removeEventListener('focus', onShow); }
  };
}

// Run `fn` whenever the named number moves (not on the first reading).
export function useOnPulse(key, fn) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => listen((_now, moved) => { if (moved.includes(key)) ref.current(); }), [key]);
}
// Every reading, for values shown directly (the review count in the menu).
export function usePulse(fn) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => listen((now) => ref.current(now)), []);
}
// Ask right away, after the person did something that changes the numbers.
export const pulseNow = () => ask();
