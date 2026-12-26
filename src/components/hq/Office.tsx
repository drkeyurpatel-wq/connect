'use client';

import { useFormStatus } from 'react-dom';
import { btn, cx, Panel, PanelHead } from './ui';


/*
 * The parts of an office form, the same on every page where something is added or changed: short fields side by side in named groups, what helps beside them (TWO in ui.tsx), and one bar at the end with the one button.
 */
/** A named group of fields: three side by side on a wide screen, two on a smaller one, one on a phone. */
export function Group({ title, note, cols = 3, children, right }: { title: string; note?: React.ReactNode; cols?: 1 | 2 | 3; children: React.ReactNode; right?: React.ReactNode }) {
  return <Panel><PanelHead title={title} note={note}>{right}</PanelHead><div className={cx('grid gap-3 p-3', cols > 1 && 'sm:grid-cols-2', cols === 3 && 'xl:grid-cols-3')}>{children}</div></Panel>;
}
/** A field that needs the whole width of its group. */
export const Whole = ({ children }: { children: React.ReactNode }) => <div className="col-span-full min-w-0">{children}</div>;

/** Something that is so or not. */
export function Tick({ name, children, note, on, value, need }: { name: string; children: React.ReactNode; note?: string; on?: boolean; value?: string; need?: boolean }) {
  return <label className="flex min-h-11 cursor-pointer items-start gap-2.5 py-1.5 text-grid xl:min-h-9"><input type="checkbox" name={name} value={value} required={need} defaultChecked={on} className="mt-0.5 h-5 w-5 shrink-0 accent-teal-700 xl:h-4 xl:w-4" /><span><span className="font-medium">{children}</span>{note ? <span className="block text-xs text-slate-600">{note}</span> : null}</span></label>;
}

/** What is said before saving or after it, and the one button. It stays in sight on a long form. */
export function Foot({ save, saving = 'Saving', error, done, children, off }: { save: string; saving?: string; error?: string; done?: string; children?: React.ReactNode; off?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <div className="save-bar sticky bottom-0 z-20 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white p-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] max-lg:bottom-[calc(56px+env(safe-area-inset-bottom))]">
      <div className="min-w-0 flex-1 text-grid" aria-live="polite">{error ? <p role="alert" className="font-medium text-red-800">{error}</p> : done ? <p role="status" className="font-medium text-emerald-800">{done}</p> : <div className="text-slate-600">{children}</div>}</div>
      <button type="submit" disabled={pending || off} className={cx(btn('main', 'md'), 'max-sm:w-full max-lg:h-12')}>{pending ? saving : save}</button>
    </div>
  );
}
