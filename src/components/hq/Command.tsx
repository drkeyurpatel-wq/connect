import { BrainCircuit, ChevronRight, ClipboardList, MonitorPlay, Sun, Target, TrendingDown } from 'lucide-react';
import Link from '@/components/shared/Link';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { Failed } from '@/components/line/Slip';
import { AGENTS } from '@/lib/ai';
import { clock, span } from '@/lib/due';
import { formatRupeesShort } from '@/lib/format';
import { place, plain, sexAge, STOPS, stopOf, type StopKey } from '@/lib/line';
import { neededSteps, notReady, type Ready } from '@/lib/ready';
import { createClient } from '@/lib/supabase/server';
import { grouped, untilWhen, WATCH_AT, type Warning, type Watch } from '@/lib/watch';
import { HospitalRow } from './HospitalRow';
import { NetworkLine } from './Line';
import { CapacityBars, Spark } from './Spark';
import { btn, Chip, cx, Delta, Face, Meter, Panel, PanelHead, Risk, type Tone } from './ui';

type N = { n: number; late: number; value?: number | null };
type Hospital = { id: string; name: string; enquiry: N; opd: N; tests: N; undated: N; insurance: N; followup: N; late: number; first_call: number | null; opd_wait: number | null; beds: { total: number; taken: number; cleaning: number }; theatre: { total: number; done: number; running: number; late: number }; lost: number | null; trend: (number | null)[] };
type Risky = { id: string; pid: string; name: string; age: number | null; sex: string | null; what: string | null; centre: string; stop: string; risk: number; why: string | null; value: number | null };
type Goal = { code: string; name: string; unit: 'count' | 'minutes' | 'percent'; more: boolean; value: number | null; usual: number | null; target: number | null };
type Desk = { code: string; name: string; n: number; late: number; people: number; oldest: string | null };
export type CommandData = {
  at: string; stops: Record<string, { n: number; late: number }>; lost: Record<string, number | null>; people: number; late: number; undated: { n: number; value: number | null }; done_today: number;
  prepared: Record<string, number> | null; desks: Desk[] | null; desks_open: boolean; hospitals: Hospital[]; watch: Watch[]; risky: Risky[]; beds: { day: string; cap: number; stays: number; planned: number; usual: number }[]; today: Goal[];
};

/** Rows of the targets list that only colour the table; they are not a result of the day. */
const LIMITS = new Set(['LOST', 'BEDS_TAKEN', 'THEATRE_LATE']);
/** How much loss between two stops is usual before it is drawn in red, in per cent. */
const ALLOW: Partial<Record<StopKey, number>> = { enquiry: 35, appointment: 20, tests: 20, surgery: 30 };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayLabel = (d: string, i: number) => (i === 0 ? 'Today' : `${DAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${Number(d.slice(8))}`);
const mins = (v: number) => (v < 90 ? `${v} min` : `${(v / 60).toFixed(1).replace(/\.0$/, '')} h`);
const goalText = (g: Goal, v: number | null) => (v === null ? '–' : g.unit === 'minutes' ? mins(v) : g.unit === 'percent' ? `${v}%` : v.toLocaleString('en-IN'));

/** Everything the network has open, what is late, who is about to be lost, and whether tomorrow has enough beds. One screen, every number opens its patients. */
export async function Command({ centre, name, wall, money, setup, ways }: { centre: string | null; name: string; wall?: boolean; money: boolean; /** May set up a hospital: is told what is still missing. */ setup?: boolean; /** How the first patients can come in. */ ways?: { href: string; label: string }[] }) {
  const crm = createClient().schema('crm'); const [{ data, error }, state] = await Promise.all([crm.rpc('command', { p_centre: centre }), setup && !wall ? crm.rpc('hospital_ready', { p_centre: centre }) : Promise.resolve({ data: null })]); const d = data as CommandData | null; const states = (state.data ?? []) as Ready[]; const unready = states.filter(notReady); const first = states.length === 1 && unready.length === 0 && !states[0].patients ? states[0] : null;
  if (error || !d) return <Failed />;
  const goal = (code: string, usual: number) => d.today.find((g) => g.code === code)?.target ?? usual; const lim = { call: goal('FIRST_CALL', 10), opd: goal('OPD_WAIT', 25), beds: goal('BEDS_TAKEN', 90) / 100, lost: goal('LOST', 30), ot: goal('THEATRE_LATE', 2) }; const today = d.today.filter((g) => !LIMITS.has(g.code));
  const watch = grouped(d.watch); const now = Date.parse(d.at); const date = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  const stations = STOPS.map((s) => ({ key: s.key, label: s.label, n: d.stops?.[s.key]?.n ?? 0, late: d.stops?.[s.key]?.late ?? 0, href: wall ? undefined : s.key === 'opd' ? '/opd?list=1' : s.href, loss: d.lost?.[s.key] ?? undefined, allow: ALLOW[s.key] }));
  const short = d.beds.find((b) => b.stays + b.planned + b.usual > b.cap); const one = d.hospitals.length === 1 ? d.hospitals[0] : null;

  return (
    <div className={wall ? 'min-h-dvh bg-ground p-5 text-[1.05rem]' : undefined}>
      <AutoRefresh seconds={60} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-xl font-semibold tracking-tight">Command centre</h1><p className="text-grid text-slate-600" data-keep-words suppressHydrationWarning>{name}, {date}, {clock(now)}</p>
        {wall ? null : <div className="ml-auto flex items-center gap-2"><Link href="/cockpit/digest" className={btn()}><Sun className="h-4 w-4" aria-hidden /><span>Morning brief</span></Link><a href="/road?wall=1" target="_blank" rel="noreferrer" className={cx(btn(), 'hidden md:inline-flex')}><MonitorPlay className="h-4 w-4" aria-hidden /><span>Wall screen</span></a></div>}
      </div>
      {unready.length > 0 ? <NotSetUp all={states} missing={unready} /> : first ? <NoPatientYet ways={ways ?? []} /> : null}

      <section className="mt-3 overflow-hidden rounded-lg bg-ink-900 px-4 pb-1 pt-3 text-white">
        <div className="flex flex-wrap items-baseline gap-x-7 gap-y-1">
          <Big v={d.people.toLocaleString('en-IN')} what="patients on the line" /><Big v={d.late.toLocaleString('en-IN')} what="late for their next step" red={d.late > 0} href={wall ? undefined : '/slipping'} />
          {money && d.undated.value ? <Big v={formatRupeesShort(d.undated.value)} what="of advised surgery has no date" href={wall ? undefined : '/cases'} /> : <Big v={d.undated.n.toLocaleString('en-IN')} what="advised surgery and have no date" href={wall ? undefined : '/cases'} />}
          <Big v={d.done_today.toLocaleString('en-IN')} what="steps done today" />
        </div>
        <div className="-mx-4 overflow-x-auto px-4"><div className="min-w-[60rem]"><NetworkLine stations={stations} /></div></div>
      </section>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_330px]">
        {one ? <div className="flex min-w-0 flex-col gap-3"><OneHospital h={one} money={money} lim={lim} />{d.desks?.length ? <Desks rows={d.desks} open={d.desks_open && !wall} now={now} /> : null}{wall ? null : <Panel><AiReady ready={d.prepared} /></Panel>}</div> : (
          <Panel className="flex flex-col">
            <PanelHead title="Hospitals" note="Red and amber are off target. Tap a hospital to see only that one." />
            <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-grid tabular-nums">
              <thead><tr className="border-b border-line text-left text-xs text-slate-500"><th className="py-1.5 pl-3 font-medium">Hospital</th>{['Enquiries', 'First call', 'OPD wait', 'Tests open', 'No date yet', 'Insurer', 'Recovery', 'Beds taken', 'Theatre', 'Lost, 30 days'].map((c, i) => <th key={c} className={cx('px-1.5 text-right font-medium', i === 9 && 'pr-3')}>{c}</th>)}</tr></thead>
              <tbody>{d.hospitals.map((h) => {
                const full = h.beds.total ? h.beds.taken / h.beds.total : 0; const lateShare = (x: N): Tone => (x.n > 0 && x.late / x.n > 0.5 ? 'bad' : x.n > 0 && x.late / x.n > 0.33 ? 'warn' : 'none'); const status: Tone = h.theatre.late > lim.ot || full > lim.beds + 0.05 || (h.lost ?? 0) > lim.lost * 1.2 ? 'bad' : (h.lost ?? 0) > lim.lost || (h.opd_wait ?? 0) > lim.opd ? 'warn' : 'good'; const trend = h.trend.filter((x): x is number => x !== null);
                const cells: { v: string; sub?: string; t?: Tone }[] = [
                  { v: String(h.enquiry.n), sub: h.enquiry.late ? `${h.enquiry.late} late` : undefined, t: lateShare(h.enquiry) }, { v: h.first_call === null ? '–' : mins(h.first_call), t: (h.first_call ?? 0) > lim.call * 2 ? 'bad' : (h.first_call ?? 0) > lim.call ? 'warn' : 'none' }, { v: h.opd_wait === null ? '–' : mins(h.opd_wait), t: (h.opd_wait ?? 0) > lim.opd * 1.6 ? 'bad' : (h.opd_wait ?? 0) > lim.opd ? 'warn' : 'none' },
                  { v: String(h.tests.n), sub: h.tests.late ? `${h.tests.late} late` : undefined, t: lateShare(h.tests) }, { v: String(h.undated.n), sub: money && h.undated.value ? formatRupeesShort(h.undated.value) : h.undated.late ? `${h.undated.late} late` : undefined, t: lateShare(h.undated) },
                  { v: String(h.insurance.n), sub: h.insurance.late ? `${h.insurance.late} late` : undefined, t: lateShare(h.insurance) }, { v: String(h.followup.n), sub: h.followup.late ? `${h.followup.late} late` : undefined, t: lateShare(h.followup) },
                ];
                return (
                  <HospitalRow key={h.id} id={h.id} off={wall}>
                    <td className="py-1.5 pl-3"><span className="flex items-center gap-2"><span className={cx('h-8 w-1 rounded-full', status === 'bad' ? 'bg-red-600' : status === 'warn' ? 'bg-amber-500' : 'bg-emerald-600')} aria-hidden /><span><span className="block font-semibold" data-keep-words>{place(h.name)}</span><span className="block text-tiny text-slate-500"><span data-keep-words>{h.late}</span> <span>late in all</span></span></span></span></td>
                    {cells.map((c, i) => <td key={i} className="px-1.5 text-right"><span className={cx('inline-block rounded px-1.5 py-0.5 leading-tight', c.t === 'bad' ? 'bg-red-50 font-semibold text-red-700' : c.t === 'warn' ? 'bg-amber-50 font-semibold text-amber-800' : '')}>{c.v}{c.sub ? <span className={cx('block text-tiny font-normal', c.t === 'bad' || c.t === 'warn' ? '' : 'text-slate-500')}>{c.sub}</span> : null}</span></td>)}
                    <td className="px-1.5"><span className="flex items-center justify-end gap-1.5"><span className="text-right">{h.beds.taken} / {h.beds.total}</span><Meter v={full * 100} tone={full > lim.beds + 0.05 ? 'bad' : full > lim.beds ? 'warn' : 'none'} className="w-10" /></span></td>
                    <td className="px-1.5 text-right"><span className={cx('inline-block rounded px-1.5 py-0.5 leading-tight', h.theatre.late > lim.ot ? 'bg-red-50 font-semibold text-red-700' : h.theatre.late > 0 ? 'bg-amber-50 font-semibold text-amber-800' : '')}>{h.theatre.done} / {h.theatre.total}{h.theatre.late ? <span className="block text-tiny font-normal">{h.theatre.late} late</span> : null}</span></td>
                    <td className="pl-1.5 pr-3"><span className="flex items-center justify-end gap-2">{trend.length > 1 ? <Spark points={trend} tone={(h.lost ?? 0) > lim.lost * 1.2 ? 'red' : 'teal'} w={44} h={20} /> : null}<span className={cx('w-8 text-right font-semibold', (h.lost ?? 0) > lim.lost * 1.2 && 'text-red-700')}>{h.lost === null ? '–' : `${h.lost}%`}</span></span></td>
                  </HospitalRow>);
              })}</tbody>
            </table></div>
            {wall ? null : <AiReady ready={d.prepared} />}
          </Panel>)}

        <Panel className="border-ai-200">
          <PanelHead title="AI watch" icon={BrainCircuit} tone="ai"><span className="text-xs text-ai-700"><span data-keep-words>{watch.length}</span> <span>now</span></span></PanelHead>
          {watch.length === 0 ? <p className="p-3 text-grid text-slate-600">Nothing is off its limit right now.</p> : <ul className={cx('divide-y divide-line overflow-y-auto', one ? 'max-h-[32rem]' : 'max-h-[23rem]')}>{watch.map((w) => (
            <li key={w.code}>{(() => { const body = (
              <><span className="flex items-start gap-2 text-grid font-semibold leading-snug"><span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', w.serious ? 'bg-red-600' : 'bg-amber-500')} aria-hidden /><span className="min-w-0 flex-1">{w.text}{w.value && money ? <span className="font-normal text-slate-600" data-keep-words>, {formatRupeesShort(w.value)}</span> : null}</span>{wall ? null : <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />}</span>
                <span className="block pl-4 text-xs leading-snug text-slate-600">{w.places.length > 1 || !one ? <span className="font-medium text-slate-800" data-keep-words>{w.places.slice(0, 3).map((x) => [x.name, x.says].filter(Boolean).join(' ')).join(', ')}{w.places.length > 3 ? ` +${w.places.length - 3}` : ''}. </span> : null}<span>{w.advice}</span></span></>); return wall ? <div className="px-3 py-2">{body}</div> : <Link href={WATCH_AT[w.code] ?? '/slipping'} className="block px-3 py-2 hover:bg-ai-50">{body}</Link>; })()}<InHandLine w={w} one={Boolean(one)} wall={wall} now={now} /></li>))}</ul>}
        </Panel>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        {wall ? null : <Panel>
          <PanelHead title="Most likely to be lost" icon={TrendingDown}><Link href="/slipping?by=risk" className={btn('quiet')}><span>Open all</span><ChevronRight className="h-4 w-4" aria-hidden /></Link></PanelHead>
          {d.risky.length === 0 ? <p className="p-3 text-grid text-slate-600">Nobody is at high risk.</p> : <ul>{d.risky.slice(0, 6).map((r) => (
            <li key={r.id} className="border-b border-line last:border-0"><Link href={`${stopOf(r.stop)?.href ?? '/slipping'}?view=high&open=${encodeURIComponent(r.id)}`} className="flex items-center gap-2.5 px-3 py-1.5 hover:bg-slate-50"><Face name={r.name} /><span className="min-w-0 flex-1"><span className="flex items-baseline gap-1.5" data-keep-words><span className="truncate text-grid font-semibold">{r.name}</span><span className="shrink-0 text-tiny text-slate-500">{sexAge(r.age, r.sex)}</span></span><span className="block truncate text-xs text-slate-600"><span>{plain(r.what)}</span><span data-keep-words>, {place(r.centre)}</span></span></span>
              {money && r.value ? <span className="shrink-0 text-right text-grid font-medium tabular-nums" data-keep-words>{formatRupeesShort(r.value)}</span> : null}<Risk v={r.risk} /></Link></li>))}</ul>}
        </Panel>}
        <Panel>
          <PanelHead title="Beds, next 7 days" note={`of ${d.beds[0]?.cap ?? 0} beds`}>{short ? <Chip tone="bad"><span data-keep-words>{dayLabel(short.day, d.beds.indexOf(short))}</span> <span>is over</span></Chip> : <Chip tone="good">Enough beds</Chip>}{wall ? null : <Link href="/beds/forecast" className={btn('quiet')}>Day by day</Link>}</PanelHead>
          <div className="px-3 pb-2.5 pt-3"><CapacityBars days={d.beds.map((b, i) => ({ label: dayLabel(b.day, i), now: i === 0, cap: Math.max(b.cap, 1), parts: [{ key: 'In bed now', n: b.stays, color: '#0f766e' }, { key: 'Planned admissions', n: b.planned, color: '#5eb8ae' }, { key: 'Usual new patients', n: b.usual, color: '#c7e4e0' }] }))} />
            <p className="mt-1 flex flex-wrap gap-x-4 text-tiny text-slate-600">{([['#0f766e', 'In bed now'], ['#5eb8ae', 'Planned'], ['#c7e4e0', 'Usual new patients']] as const).map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: c }} aria-hidden /><span>{l}</span></span>)}</p></div>
        </Panel>
        <Panel>
          <PanelHead title="Today against target" icon={Target}>{wall ? null : <Link href="/settings/targets" className={btn('quiet')}>Targets</Link>}</PanelHead>
          <ul className="divide-y divide-line text-grid">{today.map((g) => {
            const p = g.value === null || !g.target ? 0 : g.more ? (g.value / g.target) * 100 : g.value === 0 ? 100 : (g.target / g.value) * 100; const day = Math.min(1, Math.max(0.15, ((now + 330 * 60_000) % 86_400_000 / 3_600_000 - 9) / 10)); const fair = g.unit === 'count' ? p / day : p;
            const change = g.value !== null && g.usual ? Math.round(((g.value - g.usual) / g.usual) * 100) : null;
            return <li key={g.code} className="flex items-center gap-2 px-3 py-[7px]"><span className="min-w-0 flex-1 truncate">{g.name}</span><Meter v={p} tone={g.value === null ? 'none' : fair >= 95 ? 'good' : fair >= 75 ? 'warn' : 'bad'} className="w-10 shrink-0" /><span className="shrink-0 whitespace-nowrap text-right tabular-nums sm:w-[104px]" data-keep-words><b className="font-semibold">{goalText(g, g.value)}</b>{g.target === null ? null : <span className="text-xs text-slate-500"> / {goalText(g, g.target)}</span>}</span><span className="w-11 shrink-0 text-right">{change !== null && Math.abs(change) < 1000 ? <Delta v={change} upIsGood={g.more} /> : null}</span></li>;
          })}</ul>
          <p className="border-t border-line px-3 py-1.5 text-tiny text-slate-500">The arrow compares with the same time on usual days.</p>
        </Panel>
      </div>
    </div>
  );
}

/** For those who set hospitals up: which of them cannot take a patient yet, and the way to what is missing. When little is missing it is named. */
function NotSetUp({ all, missing }: { all: Ready[]; missing: Ready[] }) {
  const one = all.length === 1 ? all[0] : null; const s = one ? neededSteps(one) : []; const open = s.filter((x) => x.state === 'open');
  return (
    <div role="note" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-grid text-amber-950">
      <ClipboardList className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{!one ? <><b className="font-semibold">{missing.length === 1 ? 'One hospital is not set up yet:' : `${missing.length} hospitals are not set up yet:`}</b> <span data-keep-words>{missing.map((h) => place(h.name)).join(', ')}</span></>
        : open.length <= 2 ? <><b className="font-semibold">Still missing at this hospital:</b> <span>{open.map((x) => x.label).join(', ')}</span></>
        : <><b className="font-semibold">This hospital is not set up yet.</b> <span>{`${s.filter((x) => x.state === 'done').length} of ${s.length} steps are done.`}</span></>}</span>
      <Link href={one ? `/settings/ready?hospital=${one.id}` : '/settings/ready?hospital=all'} className={cx(btn('plain'), 'max-lg:h-11')}>{one && open.length <= 2 ? 'Add it now' : 'See what is missing'}</Link>
    </div>
  );
}

/** The first day of a hospital: everything is there, and nobody has been entered yet. */
function NoPatientYet({ ways }: { ways: { href: string; label: string }[] }) {
  return (
    <div role="note" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-grid text-teal-950">
      <ClipboardList className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1"><b className="font-semibold">This hospital is ready and has no patient yet.</b> <span>The line fills by itself from the first enquiry or check-in.</span></span>
      {ways.map((w) => <Link key={w.href} href={w.href} className={cx(btn('plain'), 'max-lg:h-11')}>{w.label}</Link>)}
    </div>
  );
}

/** What the agents have ready to be approved, by the part of the hospital it is for. */
function AiReady({ ready }: { ready: Record<string, number> | null }) {
  const all = Object.values(ready ?? {}).reduce((a, n) => a + n, 0); if (all === 0) return null;
  return (
    <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-ai-200 bg-ai-50 px-3 py-2 text-grid">
      <span className="flex items-center gap-1.5 font-semibold text-ai-800"><BrainCircuit className="h-4 w-4" aria-hidden /><span data-keep-words>{all.toLocaleString('en-IN')}</span> <span>steps ready to approve</span></span>
      {AGENTS.filter((a) => (ready?.[a.key] ?? 0) > 0).map((a) => <span key={a.key} className="text-slate-700"><b className="font-semibold tabular-nums text-slate-900" data-keep-words>{ready?.[a.key]}</b> <span>{a.label}</span></span>)}
      <Link href="/ai" className={cx(btn('plain'), 'ml-auto border-ai-200')}><span>AI desk</span><ChevronRight className="h-4 w-4" aria-hidden /></Link>
    </div>
  );
}

function Big({ v, what, red, href }: { v: string; what: string; red?: boolean; href?: string }) {
  const body = <><b className={cx('text-[24px] font-semibold leading-8 tracking-tight tabular-nums', red && 'text-red-300')} data-keep-words>{v}</b> <span className="text-teal-100">{what}</span></>;
  return href ? <Link href={href} className="rounded text-head hover:underline focus-visible:outline-white">{body}</Link> : <p className="text-head">{body}</p>;
}

/** The same figures for one hospital, as a row of tiles instead of a table with one line. */
/** Who has this warning. For one hospital it can be given to somebody from here. */
function InHandLine({ w, one, wall, now }: { w: Warning; one: boolean; wall?: boolean; now: number }) {
  const has = w.places.filter((p) => p.given);
  if (has.length === 0) return one && !wall ? <p className="-mt-1 pb-2 pl-7 pr-3"><Link href={`/huddle?about=${w.code}`} className="text-xs font-medium text-teal-800 hover:underline">Give to somebody</Link></p> : null;
  return <p className="-mt-1 pb-2 pl-7 pr-3 text-xs font-medium text-emerald-800">{one ? <><span>In hand</span>: <span data-keep-words>{plain(has[0].given?.who ?? '')}, {untilWhen(has[0].given?.due ?? null, now)}</span></> : <><span>In hand at</span> <span data-keep-words>{has.map((p) => p.name).join(', ')}</span></>}</p>;
}

function OneHospital({ h, money, lim }: { h: Hospital; money: boolean; lim: { call: number; opd: number; beds: number; lost: number; ot: number } }) {
  const full = h.beds.total ? (h.beds.taken / h.beds.total) * 100 : 0; const trend = h.trend.filter((x): x is number => x !== null);
  const t: { l: string; v: string; s: React.ReactNode; tone?: Tone; href: string }[] = [
    { l: 'Time to first call', v: h.first_call === null ? '–' : mins(h.first_call), s: `${h.enquiry.n} enquiries open`, tone: (h.first_call ?? 0) > lim.call * 2 ? 'bad' : (h.first_call ?? 0) > lim.call ? 'warn' : 'none', href: '/leads' }, { l: 'Wait in OPD', v: h.opd_wait === null ? '–' : mins(h.opd_wait), s: `${h.opd.n} patients in OPD`, tone: (h.opd_wait ?? 0) > lim.opd * 1.6 ? 'bad' : (h.opd_wait ?? 0) > lim.opd ? 'warn' : 'none', href: '/opd' },
    { l: 'Tests not done', v: String(h.tests.n), s: `${h.tests.late} late`, tone: h.tests.late * 2 > h.tests.n ? 'bad' : 'none', href: '/diagnostics' }, { l: 'Surgery without a date', v: String(h.undated.n), s: money && h.undated.value ? formatRupeesShort(h.undated.value) : `${h.undated.late} late`, tone: h.undated.late * 2 > h.undated.n ? 'bad' : 'none', href: '/cases' },
    { l: 'Insurance requests', v: String(h.insurance.n), s: `${h.insurance.late} late`, tone: h.insurance.late * 2 > h.insurance.n ? 'bad' : 'none', href: '/cashless' }, { l: 'Beds taken', v: `${h.beds.taken} / ${h.beds.total}`, s: `${h.beds.cleaning} being cleaned`, tone: full > lim.beds * 100 + 5 ? 'bad' : full > lim.beds * 100 ? 'warn' : 'none', href: '/beds' },
    { l: 'Operations today', v: `${h.theatre.done} / ${h.theatre.total}`, s: h.theatre.late ? `${h.theatre.late} late` : 'on time', tone: h.theatre.late > lim.ot ? 'bad' : h.theatre.late > 0 ? 'warn' : 'none', href: '/ot' }, { l: 'Recovery at home', v: String(h.followup.n), s: `${h.followup.late} late`, tone: h.followup.late * 3 > h.followup.n ? 'bad' : 'none', href: '/followups' },
  ];
  return (
    <Panel>
      <PanelHead title="This hospital" note="Tap a number to open its patients.">{trend.length > 1 ? <span className="flex items-center gap-2 text-xs text-slate-600"><span>Lost in 30 days</span><Spark points={trend} tone={(h.lost ?? 0) > lim.lost * 1.2 ? 'red' : 'teal'} w={60} h={20} /><b className={cx('text-grid font-semibold tabular-nums', (h.lost ?? 0) > lim.lost * 1.2 ? 'text-red-700' : 'text-slate-900')}>{h.lost}%</b></span> : null}</PanelHead>
      <ul className="cells grid grid-cols-2 sm:grid-cols-4">{t.map((x) => <li key={x.l} className="bg-white"><Link href={x.href} className="block px-3 py-3 hover:bg-slate-50"><span className="block text-xs text-slate-600">{x.l}</span><span className={cx('block text-xl font-semibold tracking-tight tabular-nums', x.tone === 'bad' ? 'text-red-700' : x.tone === 'warn' ? 'text-amber-800' : '')} data-keep-words>{x.v}</span><span className="block text-xs text-slate-500">{x.s}</span></Link></li>)}</ul>
    </Panel>
  );
}

/** What every desk of the hospital has to do today. The bar is the part that is late; a manager opens the desk's own list from here. */
function Desks({ rows, open, now }: { rows: Desk[]; open: boolean; now: number }) {
  return (
    <Panel>
      <PanelHead title="Work by desk" note={open ? 'Due today, and what is late. Tap a desk to open its list.' : 'Due today, and what is late.'} />
      <ul className="cells grid sm:grid-cols-2 lg:grid-cols-4">{rows.slice(0, 12).map((r) => {
        const share = r.n ? r.late / r.n : 0; const tone: Tone = r.late === 0 ? 'good' : share > 0.5 ? 'bad' : 'warn';
        const body = <><span className="flex items-baseline gap-2"><span className="min-w-0 flex-1 truncate text-grid font-medium">{r.name}</span><b className="text-head font-semibold tabular-nums" data-keep-words>{r.n}</b></span>
          <Meter v={r.late === 0 ? 100 : share * 100} tone={tone} className="my-1 w-full" />
          <span className="flex gap-2 text-tiny text-slate-600">{r.late > 0 ? <span className={cx('font-semibold', tone === 'bad' ? 'text-red-700' : 'text-amber-800')}><span data-keep-words>{r.late}</span> <span>late</span></span> : <span className="text-emerald-800">On time</span>}{r.oldest ? <span><span>longest</span> <span>{span(now - Date.parse(r.oldest))}</span></span> : null}<span className={cx('ml-auto', r.people === 0 && 'font-semibold text-red-700')}>{r.people === 0 ? 'nobody there' : <><span data-keep-words>{r.people}</span> <span>{r.people === 1 ? 'person' : 'people'}</span></>}</span></span></>;
        return <li key={r.code} className="bg-white">{open ? <Link href={`/work?desk=${r.code}`} className="block px-3 py-2 hover:bg-slate-50">{body}</Link> : <div className="px-3 py-2">{body}</div>}</li>;
      })}</ul>
    </Panel>
  );
}
