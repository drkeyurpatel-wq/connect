'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { pickCentre } from '@/components/shared/filter-actions';
import { cx } from './ui';

/** A hospital in the table of the network: pressing it keeps every screen on that hospital until another is picked. */
export function HospitalRow({ id, off, children }: { id: string; off?: boolean; children: React.ReactNode }) {
  const router = useRouter(); const [busy, start] = useTransition();
  const go = () => start(async () => { await pickCentre(id); router.refresh(); });
  if (off) return <tr className="border-b border-line last:border-0">{children}</tr>;
  return <tr tabIndex={0} role="button" onClick={go} onKeyDown={(e) => { if (e.key === 'Enter') go(); }} className={cx('cursor-pointer border-b border-line last:border-0 hover:bg-slate-50 focus-visible:bg-teal-50', busy && 'opacity-50')}>{children}</tr>;
}

/** A hospital as a tab above a board. Pressing the one that is open shows all of them again. */
export function HospitalTab({ id, on, children }: { id: string; on: boolean; children: React.ReactNode }) {
  const router = useRouter(); const [busy, start] = useTransition();
  return <button type="button" aria-pressed={on} disabled={busy} onClick={() => start(async () => { await pickCentre(on ? '' : id); router.refresh(); })} className={cx('block px-3 py-2 text-left', on ? 'bg-teal-50 shadow-[inset_0_-2px_0_#0f766e]' : 'bg-white hover:bg-slate-50', busy && 'opacity-50')}>{children}</button>;
}
