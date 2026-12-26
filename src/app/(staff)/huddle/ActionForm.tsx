'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { Check, ChevronRight, UserPlus } from 'lucide-react';
import Link from '@/components/shared/Link';
import { btn, Chip, cx, Panel, PanelHead } from '@/components/hq/ui';
import { Field, field } from '@/components/hq/step-parts';
import { dueOf } from '@/lib/due';
import type { Agreed } from '@/lib/huddle';
import { plain } from '@/lib/line';
import { untilWhen, type Given } from '@/lib/watch';
import { doneHere, giveAction, type GiveState } from './actions';

export type Topic = { code: string | null; text: string; advice: string | null; serious: boolean; href: string; given: Given; more?: { label: string; n: number; href: string | null }[] };
type Person = { staff_id: string; full_name: string; role_names: string };

/** Who has it and until when, in one line. */
export function InHand({ given, now }: { given: NonNullable<Given>; now: number }) {
  const due = dueOf(given.due, null, now);
  return <Chip tone={due?.tone === 'late' ? 'bad' : 'good'}><span><span>In hand</span>: <span data-keep-words>{[plain(given.who ?? ''), untilWhen(given.due, now)].filter(Boolean).join(', ')}</span></span></Chip>;
}

const Give = () => { const { pending } = useFormStatus(); return <button type="submit" disabled={pending} className={cx(btn('main', 'md'), 'w-full')}>{pending ? 'Saving' : 'Give it'}</button>; };

/** What the meeting has to decide on the left, what it agreed on the right. A topic can be given to somebody with one press. */
export function HuddleDecide({ centre, topics, people, agreed, times, now, start }: { centre: string; topics: Topic[]; people: Person[]; agreed: Agreed[]; times: [string, string][]; now: number; /** The warning the reader came with. */ start: string | null }) {
  const first = topics.find((t) => t.code && t.code === start) ?? null; const [about, setAbout] = useState<Topic | null>(first); const [title, setTitle] = useState(first ? first.advice ?? first.text : ''); const [state, run] = useFormState<GiveState, FormData>(giveAction, {}); const who = useRef<HTMLSelectElement>(null); const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.saved) { setTitle(''); setAbout(null); form.current?.reset(); } }, [state.saved]);
  const give = (t: Topic) => { setAbout(t); setTitle(t.advice ?? t.text); form.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); who.current?.focus({ preventScroll: true }); };
  const desks = Array.from(new Set(people.map((p) => p.role_names))).sort((a, b) => a.localeCompare(b)); const open = agreed.filter((a) => !a.done); const done = agreed.filter((a) => a.done);
  return (
    <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
      <Panel className="overflow-hidden">
        <PanelHead title="What needs a decision" note="The most serious first. Give each to somebody before the meeting ends." />
        {topics.length === 0 ? <p className="px-3 py-6 text-center text-grid text-slate-600">Nothing is late and nothing is off its limit.</p> : (
          <ul className="divide-y divide-line">{topics.map((t) => (
            <li key={t.code ?? t.text} className={cx('flex flex-col gap-x-3 gap-y-1.5 px-3 py-2 sm:flex-row sm:items-center', about === t && 'bg-teal-50')}>
              <span className="flex min-w-0 flex-1 items-start gap-2"><span className={cx('mt-[5px] h-2 w-2 shrink-0 rounded-full', t.serious ? 'bg-red-600' : 'bg-amber-500')} aria-hidden />
                <span className="min-w-0"><Link href={t.href} className="inline-flex items-center gap-1 text-grid font-semibold leading-snug hover:underline"><span>{t.text}</span><ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden /></Link>
                  {t.advice ? <span className="block text-xs text-slate-600">{t.advice}</span> : null}
                  {t.more?.length ? <span className="mt-1 flex flex-wrap gap-1">{t.more.map((m) => { const body = <><span>{m.label}</span> <b className="font-semibold tabular-nums" data-keep-words>{m.n}</b></>; const look = 'rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700'; return m.href ? <Link key={m.label} href={m.href} className={cx(look, 'hover:bg-teal-100')}>{body}</Link> : <span key={m.label} className={look}>{body}</span>; })}</span> : null}</span></span>
              <span className="flex shrink-0 items-center gap-2 pl-4 sm:pl-0">{t.given ? <InHand given={t.given} now={now} /> : null}<button type="button" onClick={() => give(t)} aria-pressed={about === t} className={btn(t.given ? 'quiet' : 'plain')}><UserPlus className="h-3.5 w-3.5" aria-hidden /><span>{t.given ? 'Give it on' : 'Give to somebody'}</span></button></span>
            </li>))}</ul>)}
      </Panel>

      <div className="space-y-3">
        <Panel id="give">
          <PanelHead title="Agree an action" />
          <form ref={form} action={run} className="space-y-2.5 p-3">
            <input type="hidden" hidden name="centre" value={centre} /><input type="hidden" hidden name="about" value={about?.code ?? ''} />
            <Field label="What needs to be done"><textarea name="title" required minLength={3} maxLength={200} rows={2} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example: free two beds on the third floor by noon" className={cx(field, '!h-auto py-1.5 leading-snug')} /></Field>
            <Field label="Who"><select ref={who} name="owner" required defaultValue={state.values?.owner ?? ''} className={field}><option value="" disabled>Choose a person</option>{desks.map((k) => <optgroup key={k} label={k}>{people.filter((p) => p.role_names === k).map((p) => <option key={p.staff_id} value={p.staff_id}>{plain(p.full_name)}</option>)}</optgroup>)}</select></Field>
            <Field label="Until when"><select name="due" defaultValue={state.values?.due ?? times[0][0]} className={field}>{times.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Give />
            {state.error ? <p role="alert" className="rounded bg-red-50 px-2 py-1.5 text-grid text-red-800">{state.error}</p> : null}
            {state.saved ? <p role="status" className="rounded bg-emerald-50 px-2 py-1.5 text-grid text-emerald-900">Given. It stands in that person’s My work.</p> : null}
          </form>
        </Panel>
        <Panel className="overflow-hidden">
          <PanelHead title="Agreed" note={open.length > 0 ? <><span data-keep-words>{open.length}</span> <span>open</span></> : undefined} />
          {agreed.length === 0 ? <p className="p-3 text-grid text-slate-600">No action is open.</p> : <ul className="divide-y divide-line">{[...open, ...done].map((a) => <AgreedRow key={a.id} a={a} now={now} />)}</ul>}
        </Panel>
      </div>
    </div>
  );
}

const Tick = () => { const { pending } = useFormStatus(); return <button type="submit" disabled={pending} className={btn('plain')}><Check className="h-3.5 w-3.5" aria-hidden /><span>{pending ? 'Saving' : 'Done'}</span></button>; };
/** One agreed action: what, who, until when, and the tick for whoever may set it. */
export function AgreedRow({ a, now, place }: { a: Agreed; now: number; place?: string }) {
  const [state, run] = useFormState<GiveState, FormData>(doneHere, {}); const due = dueOf(a.due, null, now);
  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <span className="min-w-0 flex-1"><span className={cx('block text-grid font-medium leading-snug', a.done && 'text-slate-500 line-through')} data-keep-words>{a.title}</span>
        <span className="block text-xs text-slate-600"><span data-keep-words>{[place, plain(a.who ?? '')].filter(Boolean).join(', ')}</span>{a.done ? <>, <span>done</span></> : due ? <span className={due.tone === 'late' ? 'font-semibold text-red-700' : ''}>, {untilWhen(a.due, now)}</span> : null}</span>
        {state.error ? <span role="alert" className="block text-xs text-red-700">{state.error}</span> : null}</span>
      {a.mine ? <form action={run}><input type="hidden" hidden name="task" value={a.id} /><Tick /></form> : null}
    </li>
  );
}
