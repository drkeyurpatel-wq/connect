'use client';

import { useEffect, useRef } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { ArrowRight } from 'lucide-react';
import Link from '@/components/shared/Link';
import { stepHere } from '@/app/(staff)/queue-actions';
import type { DoState } from '@/app/(staff)/do/actions';
import { btn, cx } from './ui';

/** A form that does one step and then lets the list move on. */
export function Do({ what, id, children, onDone, className }: { what: string; id: string; children: React.ReactNode; onDone: () => void; className?: string }) {
  const [state, action] = useFormState<DoState, FormData>(stepHere, {}); const done = useRef(onDone); done.current = onDone;
  useEffect(() => { if (state.ok) done.current(); }, [state.ok]);
  return <form action={action} className={className}><input type="hidden" hidden name="do" value={what} /><input type="hidden" hidden name="id" value={id} />{children}{state.error ? <p role="alert" className="mt-1.5 rounded bg-red-50 px-2 py-1.5 text-grid text-red-800">{state.error}</p> : null}</form>;
}
export function Go({ children, name, value, kind = 'main', wide = true, small }: { children: React.ReactNode; name?: string; value?: string; kind?: 'main' | 'plain'; wide?: boolean; small?: boolean }) {
  const { pending, data } = useFormStatus(); const me = pending && (!name || data?.get(name) === value);
  return <button type="submit" name={name} value={value} disabled={pending} className={cx(btn(kind, small ? 'sm' : 'md'), wide && 'w-full', !small && 'max-lg:h-11')}>{me ? 'Saving' : children}</button>;
}
export const Line = ({ label, children, bad }: { label: string; children: React.ReactNode; bad?: boolean }) => <p className="flex justify-between gap-3 text-grid"><span className="text-slate-600">{label}</span><span className={cx('text-right', bad ? 'font-semibold text-red-700' : 'font-medium')}>{children}</span></p>;
export const Box = ({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) => <div className="border-b border-line p-3"><p className="mb-1.5 flex items-center gap-2 text-grid font-semibold"><span>{title}</span>{right ? <span className="ml-auto font-normal">{right}</span> : null}</p>{children}</div>;
export const More = ({ href, children }: { href: string; children: React.ReactNode }) => <Link href={href} className={cx(btn('quiet'), 'mt-1.5 w-full')}><span>{children}</span><ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>;

/** A field with its label, as large as a finger on the phone and one line high on a computer. */
export const field = 'h-11 w-full rounded-md border border-slate-300 bg-white px-2.5 text-base xl:h-9 xl:text-grid';
export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>{children}</label>;
}
/** An amount in rupees. The number is checked again on the server. */
export const Rupees = ({ label, value, need }: { label: string; value?: number | null; need?: boolean }) => <Field label={label}><span className="relative block"><span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-grid text-slate-500" aria-hidden>₹</span><input name="amount" required={need} inputMode="decimal" autoComplete="off" defaultValue={value ? String(value / 100) : ''} className={cx(field, 'pl-6 tabular-nums')} /></span></Field>;
