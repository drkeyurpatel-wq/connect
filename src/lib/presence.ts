/**
 * Is somebody at this screen? Touching, typing, scrolling or moving the mouse counts, in any tab of this browser.
 * Lists that refresh by themselves do not count: a shared desktop left alone has to ask for the PIN again.
 */
const KEY = 'h1_touched';
/** Sent with a refresh that nobody asked for, so that the server does not take it for work. */
export const SELF_HEADER = 'x-h1-self';
let last = Date.now();

export function touched(now = Date.now()): void {
  if (now - last < 5_000) return;
  last = now;
  try { localStorage.setItem(KEY, String(now)); } catch { /* private window: this tab only */ }
}

/** Milliseconds since somebody last used the app in this browser. */
export function alone(now = Date.now()): number {
  let at = last;
  try { at = Math.max(at, Number(localStorage.getItem(KEY)) || 0); } catch { /* private window */ }
  return Math.max(0, now - at);
}

/** To the sign-in page and, after the PIN, back to this screen. */
export const lockUrl = () => `/auth/sign-out?reason=idle&next=${encodeURIComponent(window.location.pathname + window.location.search)}`;

/** Reads fresh numbers for a list. After two minutes without anybody at the screen the request says so. */
export async function poll(url: string): Promise<Response> {
  const r = await fetch(url, { cache: 'no-store', headers: alone() > 120_000 ? { [SELF_HEADER]: '1' } : undefined });
  if (r.status === 401) window.location.assign(lockUrl());
  return r;
}
