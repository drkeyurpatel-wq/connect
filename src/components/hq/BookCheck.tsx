'use client';

import { useRef, useState } from 'react';
import { useFormState } from 'react-dom';
import { BrainCircuit, Check, ChevronLeft } from 'lucide-react';
import Link from '@/components/shared/Link';
import { bookHealthCheck, type HcState } from '@/app/(staff)/health-checks/actions';
import { halfHours, quietest } from '@/lib/chairs';
import { clock, dayName, dayWord, lasts } from '@/lib/due';
import { formatRupees } from '@/lib/format';
import { sexAge, type Here } from '@/lib/line';
import { poll } from '@/lib/presence';
import { Send } from './BookChair';
import { FindFirst } from './FindFirst';
import { HereChip } from './Here';
import { DayStrip, hourOf } from './Lanes';
import { useNow } from './live';
import { Field, field, Pick } from './step-parts';
import { btn, Chip, cx, Face, Panel, PanelHead } from './ui';

type Plan = { id: string; name: string; price: number; tests: string[]; includes: string | null; fasting: boolean; minutes: number; from_age: number | null; only: string | null; sex_ok: boolean; age_ok: boolean; /** How often it was booked here in the last year. */ n: number };
export type CheckPlan = {
  at: string; day: string; today: string; centre: string; patient: { id: string; name: string; h1: string; age: number | null; sex: string | null; city: string | null; practice: boolean; here: Here | null } | null;
  again: { id: string; plan_id: string; plan: string; payer_id: string | null; on: string; missed: boolean } | null; /** Booked already and not finished. */ ahead: { id: string; on: string; plan: string } | null;
  plans: Plan[]; payers: { id: string; name: string; contract: boolean }[]; days: { day: string; n: number }[]; /** How many come at which time on this day. */ times: Record<string, number>;
};
const ONLY: Record<string, string> = { female: 'For women', male: 'For men' }; const say = (t: string) => clock(`2026-01-01T${t}:00+05:30`);

/** Books a health check: which plan suits this patient and what it checks, the day, a quiet time to come, and who pays. */
export function BookCheck({ first, add }: { first: CheckPlan; add: string | null }) {
  const [d, setD] = useState(first); const [busy, setBusy] = useState(false); const [bad, setBad] = useState<string | null>(null); const asked = useRef(0); const [state, action] = useFormState<HcState, FormData>(bookHealthCheck, {}); const now = useNow(d.at); const pe = d.patient; const ag = first.again;
  const fits = d.plans.filter((p) => p.sex_ok && p.age_ok); const [plan, setPlan] = useState<string | null>(() => (!pe ? null : d.plans.find((p) => p.id === ag?.plan_id && p.sex_ok)?.id ?? null)); const [pays, setPays] = useState(ag?.payer_id ? 'company' : 'patient'); const [payer, setPayer] = useState(ag?.payer_id ?? '');
  const today = d.day === d.today; const nowH = hourOf(new Date(now).toISOString(), d.day); const nowT = today ? `${String(Math.floor(nowH)).padStart(2, '0')}:${String(Math.floor((nowH % 1) * 60)).padStart(2, '0')}` : '00:00';
  const chosen = d.plans.find((p) => p.id === plan) ?? null; const rows = halfHours(d.times, 7, chosen && !chosen.fasting ? 15 : 11); const offered = quietest(rows.filter((r) => r.at >= '07:30' && r.at <= (chosen && !chosen.fasting ? '15:00' : '10:00')), nowT); const [time, setTime] = useState<string | null>(null); const at = time ?? offered ?? '';
  const past = Boolean(today && at && at < nowT); const company = d.payers.find((p) => p.id === payer) ?? null; const off = !chosen || !at || past || (pays === 'company' && !payer);

  const load = async (day: string) => {
    const me = ++asked.current; setBusy(true); const q = new URLSearchParams({ what: 'check-plan', day, centre: d.centre, ...(pe ? { person: pe.id } : {}), ...(ag ? { again: ag.id } : {}) });
    try {
      const r = await poll(`/api/board?${q}`); if (me !== asked.current) return; if (!r.ok) { setBad('The day could not be loaded. Try again.'); return; }
      const x = (await r.json()) as CheckPlan; setBad(null); setD(x); setTime(null); const u = new URLSearchParams({ ...(pe ? { person: pe.id } : {}), ...(ag ? { again: ag.id } : {}), date: x.day }); window.history.replaceState(window.history.state, '', `/health-checks/new?${u}`);
    } catch { if (me === asked.current) setBad('No connection. Try again.'); } finally { if (me === asked.current) setBusy(false); }
  };

  return (
    <div>
      <p className="mb-1"><Link href={`/health-checks?date=${d.day}`} className="inline-flex min-h-8 items-center gap-1 text-grid font-medium text-teal-800 underline-offset-4 hover:underline"><ChevronLeft className="h-4 w-4" aria-hidden /><span>Health checks</span></Link></p>
      <h1 className="text-xl font-semibold tracking-tight">{ag?.missed ? 'Book this health check again' : 'Book a health check'}</h1>
      <DayStrip days={d.days.filter((x) => x.day >= d.today)} day={d.day} from={d.today} onGo={(day) => { if (day !== d.day) void load(day); }} />
      {bad ? <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-grid text-red-800">{bad}</p> : null}

      <div className={cx('mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_388px]', busy && 'pointer-events-none opacity-60')} aria-busy={busy}>
        <Panel className={cx(!pe && 'max-xl:order-2')}><PanelHead title={pe ? 'Which plan?' : 'Plans'} note={pe && fits.length < d.plans.length ? <><span data-keep-words>{fits.length}</span> <span>suit this patient</span></> : <><span data-keep-words>{d.plans.length}</span> <span>plans</span></>} />
          {d.plans.length === 0 ? <p className="px-4 py-12 text-center text-head font-semibold">No plan is set up here yet. An admin adds them in Settings.</p> : (
            <ul className="divide-y divide-line">{[...d.plans].sort((a, b) => Number(b.sex_ok && b.age_ok) - Number(a.sex_ok && a.age_ok)).map((p) => { const on = plan === p.id; const no = Boolean(pe) && !p.sex_ok; return (
              <li key={p.id} className={cx(on && 'bg-teal-50/60')}>
                <button type="button" disabled={no || !pe} aria-pressed={pe ? on : undefined} onClick={() => setPlan(p.id)} className={cx('grid w-full grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start gap-x-3 px-3 py-2.5 text-left', no ? 'opacity-60' : pe && 'hover:bg-slate-50', !pe && 'cursor-default')}>
                  <span className={cx('mt-0.5 grid h-5 w-5 place-items-center rounded-full border', on ? 'border-brand bg-brand text-white' : 'border-slate-400 bg-white', !pe && 'invisible')} aria-hidden>{on ? <Check className="h-3 w-3" strokeWidth={3} /> : null}</span>
                  <span className="min-w-0"><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><b className="text-head font-semibold">{p.name}</b>{p.only ? <Chip tone={pe && !p.sex_ok ? 'bad' : 'none'}><span>{ONLY[p.only] ?? 'Not for everybody'}</span></Chip> : null}{p.from_age ? <Chip tone={pe && !p.age_ok ? 'warn' : 'none'}><span>From</span> <span data-keep-words>{p.from_age}</span> <span>years</span></Chip> : null}{p.fasting ? <Chip><span>Empty stomach</span></Chip> : null}</span>
                    <span className="mt-0.5 block text-xs text-slate-600"><span data-keep-words>{p.tests.length}</span> <span>tests</span>, <span>about</span> <span>{lasts(p.minutes)}</span>{p.n > 0 ? <>, <span data-keep-words>{p.n}</span> <span>in the last year</span></> : null}</span>
                    {on || !pe ? <span className="mt-1.5 block columns-1 gap-x-6 text-grid sm:columns-2 lg:columns-3">{p.tests.map((t) => <span key={t} className="flex gap-1.5 break-inside-avoid py-px"><span className="mt-[8px] h-1 w-1 shrink-0 rounded-full bg-brand" aria-hidden /><span>{t}</span></span>)}{p.includes ? <span className="flex gap-1.5 break-inside-avoid py-px"><span className="mt-[8px] h-1 w-1 shrink-0 rounded-full bg-brand" aria-hidden /><span>{p.includes}</span></span> : null}</span> : <span className="mt-0.5 line-clamp-1 text-xs text-slate-500">{p.tests.join(', ')}</span>}</span>
                  <span className="text-right text-name font-semibold tabular-nums" data-keep-words>{formatRupees(p.price)}</span></button></li>); })}</ul>)}</Panel>

        {!pe ? <div className="max-xl:order-1"><FindFirst to={`/health-checks/new?date=${d.day}`} add={add} /></div> : (
          <form action={action} className="min-w-0 rounded-lg border border-line bg-white" onSubmit={(e) => { if (off) e.preventDefault(); }}>
            <input type="hidden" hidden name="person_id" value={pe.id} /><input type="hidden" hidden name="plan_id" value={plan ?? ''} /><input type="hidden" hidden name="booked_for" value={d.day} /><input type="hidden" hidden name="arrive_at" value={at} /><input type="hidden" hidden name="centre_id" value={d.centre} />
            <div className="flex items-start gap-3 border-b border-line p-3"><Face name={pe.name} size="lg" />
              <div className="min-w-0 flex-1"><p className="text-name font-semibold leading-tight" data-keep-words>{pe.name}</p><p className="text-xs text-slate-600" data-keep-words>{[sexAge(pe.age, pe.sex), pe.h1, pe.city].filter(Boolean).join(', ')}</p>
                <p className="mt-1 flex flex-wrap gap-1.5 empty:hidden">{pe.here ? <HereChip h={pe.here} /> : null}{pe.practice ? <Chip><span>Practice</span></Chip> : null}</p></div>
              {ag ? null : <Link href={`/health-checks/new?date=${d.day}`} className={cx(btn('quiet'), '-mr-1 text-xs')}>Other patient</Link>}</div>
            {ag || d.ahead ? <div className="space-y-1 border-b border-line p-3 text-grid">{ag ? <p><span>{ag.missed ? 'Missed' : 'Last health check'}</span>: <span>{ag.plan}</span>, <span data-keep-words>{dayWord(ag.on)}</span></p> : null}
              {d.ahead ? <p className="rounded-md bg-amber-50 px-2.5 py-2 text-amber-950"><span>This patient already has a health check</span>: <Link href={`/health-checks/${d.ahead.id}`} className="font-medium underline underline-offset-2"><span>{d.ahead.plan}</span>, <span data-keep-words>{dayWord(d.ahead.on)}</span></Link></p> : null}</div> : null}

            <div className="border-b border-ai-200 bg-ai-50 p-3"><p className="flex items-center gap-1.5 text-grid font-semibold text-ai-800"><BrainCircuit className="h-4 w-4" aria-hidden />{offered ? <><span>A quiet time to come:</span> <span data-keep-words>{say(offered)}</span></> : <span>The morning of this day is over. Pick the next day.</span>}</p>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5" role="group" aria-label="When does the patient come?">{rows.map((r) => { const gone = today && r.at < nowT; const on = at === r.at; return <button key={r.at} type="button" disabled={gone} aria-pressed={on} onClick={() => setTime(r.at)} className={cx('min-h-11 rounded-md border bg-white px-1 py-1 text-center disabled:opacity-50 xl:min-h-[40px]', on ? 'border-ai-700 ring-1 ring-ai-700' : 'border-ai-200 hover:border-ai-600')}><span className="block text-xs font-semibold tabular-nums" data-keep-words>{say(r.at)}</span><span className="block text-tiny leading-tight text-slate-600">{r.n > 0 ? <><span data-keep-words>{r.n}</span> <span>come</span></> : <span>nobody yet</span>}</span></button>; })}</div></div>

            <div className="space-y-3 border-b border-line p-3">
              <Field label="Exact time"><input type="time" value={at} onChange={(e) => setTime(e.target.value || null)} required className={cx(field, 'w-36')} /></Field>
              {past ? <p role="alert" className="rounded-md bg-red-50 px-2.5 py-2 text-grid text-red-800">That time has passed.</p> : null}
              {chosen?.fasting ? <p className="text-grid text-amber-800">Tell the patient: nothing to eat for 10 hours before, water is allowed.</p> : null}{chosen && !chosen.age_ok ? <p className="rounded-md bg-amber-50 px-2.5 py-2 text-grid text-amber-950"><span>This plan is meant for patients from</span> <span data-keep-words>{chosen.from_age}</span> <span>years</span>.</p> : null}
              <Pick name="pays" label="Who pays?" options={[['patient', 'The patient'], ['company', 'A company']]} value={pays} onPick={(v) => { setPays(v); if (v === 'patient') setPayer(''); }} />
              {pays === 'company' ? <Field label="Which company?"><select name="corporate_account_id" value={payer} onChange={(e) => setPayer(e.target.value)} required className={field} data-keep-words><option value="" disabled data-words>Pick one</option>{d.payers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field> : <input type="hidden" hidden name="corporate_account_id" value="" />}
              {company && !company.contract ? <p className="rounded-md bg-amber-50 px-2.5 py-2 text-grid text-amber-950">This company has no contract on that day. Ask before you book.</p> : null}
              <Field label="Note for the desk"><input name="note" maxLength={300} autoComplete="off" className={field} /></Field>
            </div>
            <div className="p-3">{state.error ? <p role="alert" className="mb-2 rounded-md bg-red-50 px-2.5 py-2 text-grid text-red-800">{state.error}</p> : null}
              <Send off={off}>{chosen ? <><span>Book</span><span>{dayName(d.day)}</span>{at ? <span data-keep-words>{say(at)},</span> : null}<span data-keep-words>{formatRupees(chosen.price)}</span></> : <span>Pick a plan first</span>}</Send></div>
          </form>)}
      </div>
    </div>
  );
}
