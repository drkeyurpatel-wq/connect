import { useSyncExternalStore } from 'react';

/** The screen the person has asked for and that has not arrived yet, or null. */
let going: string | null = null;
const listeners = new Set<() => void>();
const listen = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export function setGoing(path: string | null) { if (path === going) return; going = path; listeners.forEach((f) => f()); }
export const useGoing = () => useSyncExternalStore(listen, () => going, () => null);
