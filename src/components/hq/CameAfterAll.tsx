'use client';

import { useRouter } from 'next/navigation';
import { Do, Go } from './step-parts';
import { Panel } from './ui';

/** A patient who was marked as missing by mistake, or who came late. The call to fix another day is taken back with it. */
export function CameAfterAll({ what, id }: { what: 'session' | 'check'; id: string }) {
  const router = useRouter();
  return <Panel className="p-3 text-grid"><p className="font-semibold">Did the patient come after all?</p><Do what={what} id={id} onDone={() => { window.dispatchEvent(new Event('h1:changed')); router.refresh(); }} className="mt-2"><Go name="step" value="undo" kind="plain">Yes, back to booked</Go></Do></Panel>;
}
