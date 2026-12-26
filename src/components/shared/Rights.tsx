'use client';

import { createContext, useContext, useMemo } from 'react';
import { mayOpen } from '@/lib/rights';

const Rights = createContext<Set<string> | null>(null);
const Model = createContext(false);

/** What the signed-in person may do, for the links and buttons of every staff screen. Outside the staff frame everything is open. */
export function RightsProvider({ codes, model, children }: { codes: string[]; /** A language model is connected. */ model: boolean; children: React.ReactNode }) {
  const set = useMemo(() => new Set(codes), [codes]);
  return <Rights.Provider value={set}><Model.Provider value={model}>{children}</Model.Provider></Rights.Provider>;
}
/** Tells whether the buttons that ask the language model are shown. */
export const useModelOn = (): boolean => useContext(Model);
/** Tells whether the person who is signed in holds a permission. The database checks it again. */
export function useHas(): (permission: string) => boolean {
  const set = useContext(Rights);
  return (p) => !set || set.has(p);
}
/** Tells whether an address may be opened by the person who is signed in. */
export function useMay(): (href: string) => boolean {
  const set = useContext(Rights);
  return (href) => !set || mayOpen(href, (p) => set.has(p));
}
