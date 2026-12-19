// Cookie names and timings shared by the middleware and server code.
export const ROLE_COOKIE = 'h1_role';
export const SEEN_COOKIE = 'h1_seen';
/** Minutes without activity before a signed-in screen asks for the PIN again. */
export const IDLE_MINUTES = Number(process.env.SESSION_IDLE_MINUTES ?? 30);
