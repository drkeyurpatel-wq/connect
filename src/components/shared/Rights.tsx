'use client';

import { createContext, useContext, useMemo } from 'react';
import { mayOpen } from '@/lib/rights';

const Rights = createContext<Set<string> | null>(null);

/** What the signed-in person may do, for the links and buttons of every staff screen. Outside the staff frame everything is open. */
export function RightsProvider({ codes, children }: { codes: string[]; children: React.ReactNode }) {
  const set = useMemo(() => new Set(codes), [codes]);
  return <Rights.Provider value={set}>{children}</Rights.Provider>;
}
/** Tells whether an address may be opened by the person who is signed in. */
export function useMay(): (href: string) => boolean {
  const set = useContext(Rights);
  return (href) => !set || mayOpen(href, (p) => set.has(p));
}
