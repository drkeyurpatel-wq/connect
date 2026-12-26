'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useFormState, useFormStatus } from 'react-dom';
import { ArrowRight } from 'lucide-react';
import Link from '@/components/shared/Link';
import { stepHere } from '@/app/(staff)/queue-actions';
import type { DoState } from '@/app/(staff)/do/actions';
import { btn, cx, field } from './ui';

/** A form that does one step and then lets the list move on. */
export function Do({ what, id, children, onDone, className }: { what: string; id: string; children: React.ReactNode; onDone: () => void; className?: string }) {
  const [state, action] = useFormState<DoState, FormData>(stepHere, {}); const done = useRef(onDone); done.current = onDone;
  useEffect(() => { if (state.ok) done.current(); }, [state.ok]);
  return <form action={action} className={className}><input type="hidden" hidden name="do" value={what} /><input type="hidden" hidden name="id" value={id} />{children}{state.error ? <p role="alert" className="mt-1.5 rounded bg-red-50 px-2 py-1.5 text-grid text-red-800">{state.error}</p> : null}</form>;
}
export function Go({ children, name, value, kind = 'main', wide = true, small }: { children: React.ReactNode; name?: string; value?: string; kind?: 'main' | 'plain' | 'quiet'; wide?: boolean; small?: boolean }) {
  const { pending, data } = useFormStatus(); const me = pending && (!name || data?.get(name) === value);
  return <button type="submit" name={name} value={value} disabled={pending} className={cx(btn(kind, small ? 'sm' : 'md'), wide && 'w-full', !small && 'max-lg:h-11')}>{me ? 'Saving' : children}</button>;
}
export const Line = ({ label, children, bad }: { label: string; children: React.ReactNode; bad?: boolean }) => <p className="flex justify-between gap-3 text-grid"><span className="text-slate-600">{label}</span><span className={cx('text-right', bad ? 'font-semibold text-red-700' : 'font-medium')}>{children}</span></p>;
export const Box = ({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) => <div className="border-b border-line p-3"><p className="mb-1.5 flex items-center gap-2 text-grid font-semibold"><span>{title}</span>{right ? <span className="ml-auto font-normal">{right}</span> : null}</p>{children}</div>;
/** Whether a link leads somewhere else. A theatre booking and a request to an insurer open on the page of the operation or of the stay: there they would lead back to the same page. */
export function useElsewhere(href: string): boolean {
  const path = usePathname(); const to = href.split(/[?#]/)[0];
  return to !== path && !(/^\/(cases|inpatients)\/[0-9a-f-]{36}$/.test(path) && /^\/(ot|cashless)\/[0-9a-f-]{36}$/.test(to));
}
/** The way to the page of this thing, on every other page. */
export function More({ href, children }: { href: string; children: React.ReactNode }) {
  if (!useElsewhere(href)) return null;
  return <Link href={href} className={cx(btn('quiet'), 'mt-1.5 w-full')}><span>{children}</span><ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>;
}

/** A field with its label, as large as a finger on the phone and one line high on a computer. */
export { field };
export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>{children}</label>;
}
/** An amount in rupees. The number is checked again on the server. */
export const Rupees = ({ label, value, need, name = 'amount' }: { label: string; /** In paise. */ value?: number | null; need?: boolean; name?: string }) => <Field label={label}><span className="relative block"><span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-grid text-slate-500" aria-hidden>₹</span><input name={name} required={need} inputMode="decimal" autoComplete="off" defaultValue={value ? String(value / 100) : ''} className={cx(field, 'pl-6 tabular-nums')} /></span></Field>;

type Saved = { error?: string; saved?: unknown; stamp?: unknown };
/** A form that saves through its own server action, shows what went wrong, and lets the page read itself again when it is saved. */
export function Act<S extends Saved>({ action, fields, onDone, children, className }: { action: (prev: S, form: FormData) => Promise<S>; fields?: Record<string, string>; onDone?: (s: S) => void; children: React.ReactNode | ((s: S) => React.ReactNode); className?: string }) {
  const [state, run] = useFormState<S, FormData>(action as (prev: Awaited<S>, form: FormData) => Promise<S>, {} as Awaited<S>); const done = useRef(onDone); done.current = onDone; const seen = useRef(state);
  useEffect(() => { if (state === seen.current) return; seen.current = state; if (!state.error) done.current?.(state); }, [state]);
  return <form action={run} className={className}>{Object.entries(fields ?? {}).map(([k, v]) => <input key={k} type="hidden" hidden name={k} value={v} />)}{typeof children === 'function' ? children(state) : children}{state.error ? <p role="alert" className="mt-1.5 rounded-md bg-red-50 px-2.5 py-2 text-grid text-red-800">{state.error}</p> : null}</form>;
}
type Step = { action: (prev: { error?: string }, form: FormData) => Promise<{ error?: string }>; fields: Record<string, string>; children: React.ReactNode; className?: string; /** For a button that is only a picture. */ label?: string };
/** One small button in a row of a list. It saves at once, and says so when it was refused. */
export function Tap({ action, fields, children, className, label, disabled }: Step & { disabled?: boolean }) {
  return <Act action={action} fields={fields}><button type="submit" disabled={disabled} aria-label={label} title={label} className={className}>{children}</button></Act>;
}
/** A small step that cannot be taken back on the screen: the button asks once before it saves. */
export function Sure({ action, fields, children, className, label, ask, yes, onDone }: Step & { ask: string; yes: string; onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" onClick={() => setOpen(true)} aria-label={label} title={label} className={className}>{children}</button>;
  return (
    <Act action={action} fields={fields} onDone={() => { setOpen(false); onDone?.(); }} className="w-64 max-w-full whitespace-normal rounded-md border border-amber-300 bg-amber-50 p-2.5 text-left">
      <p className="text-grid text-amber-950">{ask}</p>
      <div className="mt-2 flex flex-wrap gap-2"><Go kind="plain" wide={false}>{yes}</Go><button type="button" autoFocus onClick={() => setOpen(false)} className={cx(btn('quiet', 'md'), 'max-lg:h-11')}>Go back</button></div>
    </Act>
  );
}

/** One of a few, as buttons in one row. */
export function Pick({ name, label, options, value, onPick, small }: { name: string; label: string; options: [string, string][]; value: string; onPick: (v: string) => void; small?: boolean }) {
  return (
    <fieldset className="min-w-0"><legend className="mb-1 text-xs font-medium text-slate-600">{label}</legend><input type="hidden" hidden name={name} value={value} />
      <div className="flex flex-wrap gap-1.5">{options.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onPick(k)} className={cx(btn('plain', 'md'), 'max-lg:h-11', small ? 'min-w-9 px-2 lg:h-8' : 'lg:h-9', value === k && '!border-brand !bg-brand !text-white')}>{l}</button>)}</div></fieldset>
  );
}

/** One of a few, as buttons: seen at a glance, one tap. */
export function Pills({ label, options, value, onPick }: { label: string; options: Record<string, string>; value: string; onPick: (v: string) => void }) {
  return <div role="group" aria-label={label}><span className="mb-1 block text-xs font-medium text-slate-600">{label}</span><div className="flex flex-wrap gap-1.5">{Object.entries(options).map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onPick(k)} className={cx(btn(), 'max-lg:h-11', value === k && '!border-brand !bg-brand !text-white')}>{l}</button>)}</div></div>;
}
