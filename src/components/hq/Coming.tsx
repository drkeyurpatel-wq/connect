'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Siren } from 'lucide-react';
import Link from '@/components/shared/Link';
import { CAME_BY, cameBy, MINUTES, minutesTo, type OnTheWay } from '@/lib/coming';
import { clock, span } from '@/lib/due';
import { place, plain, sexAge } from '@/lib/line';
import { poll } from '@/lib/presence';
import { useNow } from './live';
import { Box, Do, Field, field, Go, Line } from './step-parts';
import { btn, Chip, cx, Panel, PanelHead } from './ui';

const ON = '!border-brand !bg-brand !text-white';

/** How the patient came or comes, as buttons. Pressed again, it is open again. */
export function CameBy({ label, value, onPick }: { label: string; value: string; onPick: (key: string) => void }) {
  return <div role="group" aria-label={label}><span className="mb-1 block text-xs font-medium text-slate-600">{label}</span><div className="flex flex-wrap gap-1.5">{CAME_BY.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onPick(value === k ? '' : k)} className={cx(btn('plain', 'md'), 'px-2.5 max-lg:h-11 lg:h-8 lg:text-grid', value === k && ON)}><span data-keep-words={k === '108' || undefined}>{l}</span></button>)}</div></div>;
}

/** In how many minutes the patient is here. */
export function InMinutes({ start = '30' }: { start?: string }) {
  const [min, setMin] = useState(start);
  return <div role="group" aria-label="Here in how many minutes?"><input type="hidden" hidden name="minutes" value={min} /><span className="mb-1 block text-xs font-medium text-slate-600">Here in how many minutes?</span><div className="flex flex-wrap gap-1.5">{MINUTES.map((m) => <button key={m} type="button" aria-pressed={min === String(m)} onClick={() => setMin(String(m))} className={cx(btn('plain', 'md'), 'min-w-[2.75rem] px-2 tabular-nums max-lg:h-11 lg:h-8 lg:text-grid', min === String(m) && ON)}><span data-keep-words>{m}</span></button>)}</div></div>;
}

/** What the hospital has to know about an emergency on its way. The names of the inputs are what crm.emergency_announce reads. */
export function ComingFields({ what, centre }: { /** Asks what happened, when nobody wrote it down yet. */ what?: boolean; /** The hospital of the patient. Whoever works for several is asked which one is closest. */ centre?: string }) {
  const [by, setBy] = useState(''); const [hospitals, setHospitals] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => { if (!centre) return; let on = true; void poll('/api/board?what=hospitals').then(async (r) => { if (on && r.ok) setHospitals((await r.json()) as { id: string; name: string }[]); }).catch(() => undefined); return () => { on = false; }; }, [centre]);
  return (
    <div className="space-y-3">
      <p className="rounded-md bg-red-50 px-2.5 py-2 text-grid text-red-950">Not awake, cannot breathe well, or bleeding? Then they call <b className="font-semibold" data-keep-words>108</b> now.</p>
      {what ? <Field label="What happened?"><input name="what" required maxLength={200} autoComplete="off" className={field} /></Field> : null}
      {hospitals.length > 1 ? <Field label="Which hospital is closest?"><select name="centre_id" defaultValue={centre} className={field} data-keep-words>{hospitals.map((h) => <option key={h.id} value={h.id}>{place(h.name)}</option>)}</select></Field> : centre ? <input type="hidden" hidden name="centre_id" value={centre} /> : null}
      <InMinutes /><input type="hidden" hidden name="came_by" value={by} /><CameBy label="How do they come?" value={by} onPick={setBy} />
    </div>
  );
}

/** On the chart: the patient, or somebody at home, is on the phone and needs help now. */
export function Announce({ person, centre }: { person: string; centre: string }) {
  const router = useRouter(); const [open, setOpen] = useState(false); const [told, setTold] = useState(false);
  if (!open) return <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><button type="button" onClick={() => { setOpen(true); setTold(false); }} className={cx(btn(), '!border-red-300 !text-red-800 hover:!bg-red-50')}><Siren className="h-4 w-4" aria-hidden /><span>Comes as an emergency</span></button>{told ? <p role="status" className="text-grid font-medium text-teal-800">The hospital expects the patient.</p> : null}</div>;
  return (
    <Do what="announce" id={person} onDone={() => { setOpen(false); setTold(true); window.dispatchEvent(new Event('h1:changed')); router.refresh(); }} className="space-y-3">
      <ComingFields what centre={centre} /><div className="flex flex-wrap gap-2"><Go wide={false}>Tell the hospital now</Go><button type="button" onClick={() => setOpen(false)} className={btn('plain', 'md')}>Close</button></div>
    </Do>
  );
}

/** "in 12 min" or "8 min late", with the time beside it. */
export function DueHere({ at, now }: { at: string; now: number }) {
  const m = minutesTo(at, now); const t = <span data-keep-words>{span(Math.abs(m) * 60_000)}</span>;
  return <span className={cx('whitespace-nowrap', m < 0 ? 'font-semibold text-red-700' : 'text-slate-700')}>{Math.abs(m) < 1 ? <span>now</span> : m > 0 ? <><span>in</span> {t}</> : <>{t} <span>late</span></>}</span>;
}

/** Everybody who was told to come to the emergency and is not here yet, who is expected first on top. */
export function ComingList({ rows, at, network, admit, picked, onPick, open, onDone }: { rows: OnTheWay[]; at: string; network?: boolean; /** Whether the reader may give a doctor and a bed. */ admit?: boolean; picked?: string | null; /** On the emergency page: takes the patient over into the form. */ onPick?: (o: OnTheWay) => void; /** On a board: brings up the panel. */ open?: (id: string) => void; /** The steps stand under the picked patient. */ onDone?: () => void }) {
  const now = useNow(at); if (rows.length === 0) return null;
  return (
    <Panel className="border-red-300"><PanelHead title="Emergency on the way" note={<span data-keep-words>{rows.length}</span>} icon={Siren} tone="bad" />
      <ul className="divide-y divide-line">{rows.map((o) => { const by = cameBy(o.came_by); const on = picked === o.id; return (
        <li key={o.id} className={cx('px-3 py-2', on && 'bg-teal-50')}>
          <button type="button" onClick={() => (onPick ? onPick(o) : open?.(`emergency:${o.id}`))} aria-pressed={onPick ? on : undefined} className="block w-full text-left"><span className="flex items-baseline gap-2 text-grid"><b className="truncate font-semibold" data-keep-words>{plain(o.name)}</b><span className="shrink-0 text-tiny text-slate-600" data-keep-words>{sexAge(o.age, o.sex)}</span><span className="ml-auto shrink-0 text-xs"><DueHere at={o.at} now={now} /></span></span>
            <span className="block text-xs leading-snug text-slate-700" data-keep-words>{o.what}</span></button>
          <div className="mt-1 flex min-h-7 flex-wrap items-center gap-1.5 text-xs text-slate-600"><span className="min-w-0 truncate">{by ? <span data-keep-words={o.came_by === '108' || undefined}>{by}</span> : null}{network ? <span data-keep-words>{by ? ', ' : ''}{place(o.centre)}</span> : null}</span>
            {onPick || !admit ? null : <Link href={`/admissions/direct?coming=${o.id}`} className={cx(btn(), 'ml-auto shrink-0')}>Doctor and bed</Link>}
            {on && onDone ? <ComingSteps id={o.id} onDone={onDone} small /> : null}</div>
        </li>); })}</ul></Panel>
  );
}

export type ComingFacts = { id: string; what: string; came_by: string | null; at: string; said_by: string | null; said_at: string; /** The clock of the hospital. */ now: string; can: boolean; can_admit: boolean };

/** The patient comes later, was here and needed no bed, or never came. */
function ComingSteps({ id, onDone, small, children }: { id: string; onDone: () => void; small?: boolean; /** The main step, above the others. */ children?: React.ReactNode }) {
  const [part, setPart] = useState<'later' | 'seen' | null>(null); const plainBtn = cx(btn('plain', small ? 'sm' : 'md'), 'max-lg:h-11'); const back = <button type="button" onClick={() => setPart(null)} className={cx(btn('plain', 'md'), 'w-full max-lg:h-11')}>Back</button>;
  if (part === 'later') return <Do what="coming" id={id} onDone={onDone} className="mt-2 w-full space-y-2.5"><input type="hidden" hidden name="step" value="later" /><InMinutes /><div className="grid grid-cols-2 gap-1.5"><Go>Save the new time</Go>{back}</div></Do>;
  if (part === 'seen') return <Do what="coming" id={id} onDone={onDone} className="mt-2 w-full space-y-2.5"><input type="hidden" hidden name="step" value="seen" /><Field label="What was done for the patient?"><input name="note" required maxLength={300} autoComplete="off" autoFocus className={field} /></Field><div className="grid grid-cols-2 gap-1.5"><Go>Save</Go>{back}</div></Do>;
  const later = <button type="button" onClick={() => setPart('later')} className={plainBtn}>Comes later</button>; const seen = <button type="button" onClick={() => setPart('seen')} className={plainBtn}>Came, no bed needed</button>;
  if (small) return <div className="flex w-full flex-wrap gap-1.5">{later}{seen}<Do what="coming" id={id} onDone={onDone}><Go name="step" value="no_show" kind="plain" wide={false} small>Did not come: call the patient</Go></Do></div>;
  return <div className="mt-2.5 space-y-1.5">{children}<div className="grid grid-cols-2 gap-1.5">{later}{seen}</div><Do what="coming" id={id} onDone={onDone}><Go name="step" value="no_show" kind="plain">Did not come: call the patient</Go></Do><p className="text-xs text-slate-600">The call centre rings the patient at once.</p></div>;
}

/** The panel of an emergency on its way: when, how, who told us, and what is next. */
export function ComingStep({ c, onDone }: { c: ComingFacts; onDone: () => void }) {
  const now = useNow(c.now);
  return (
    <Box title="Emergency on the way" right={<Chip tone={minutesTo(c.at, now) < 0 ? 'bad' : 'warn'}><DueHere at={c.at} now={now} /></Chip>}>
      <Line label="Expected at"><span data-keep-words>{clock(c.at)}</span></Line>{cameBy(c.came_by) ? <Line label="How they come"><span data-keep-words={c.came_by === '108' || undefined}>{cameBy(c.came_by)}</span></Line> : null}
      {c.said_by ? <Line label="Told us"><span data-keep-words>{plain(c.said_by)}, {clock(c.said_at)}</span></Line> : null}
      {c.can ? <ComingSteps id={c.id} onDone={onDone}>{c.can_admit ? <Link href={`/admissions/direct?coming=${c.id}`} className={cx(btn('main', 'md'), 'w-full max-lg:h-11')}><span>Doctor and bed</span><ArrowRight className="h-4 w-4" aria-hidden /></Link> : null}</ComingSteps> : null}
    </Box>
  );
}
