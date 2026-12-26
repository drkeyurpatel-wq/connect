/** Which version of the app this is. A screen on a wall, open for weeks, compares it and loads itself again when it is an old one. */
export const BUILD = (process.env.VERCEL_GIT_COMMIT_SHA ?? 'local').slice(0, 12);
