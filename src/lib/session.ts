// Cookie names and timings shared by the middleware and server code.
export const ROLE_COOKIE = 'h1_role';
export const SEEN_COOKIE = 'h1_seen';
/** Minutes without activity before a signed-in screen asks for the PIN again. */
export const IDLE_MINUTES = Number(process.env.SESSION_IDLE_MINUTES ?? 30);

/** A path inside this app to go to after sign-in. Anything that could lead to another site becomes "/". */
export function safePath(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\') || /[\u0000-\u001f]/.test(next)) return '/';
  return next;
}
