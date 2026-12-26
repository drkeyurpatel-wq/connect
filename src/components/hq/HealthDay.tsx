'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Plus } from 'lucide-react';
import Link from '@/components/shared/Link';
import { clock, dayMonth, daysFrom, dayWord } from '@/lib/due';
import { formatRupees } from '@/lib/format';
import { place, plain, sexAge } from '@/lib/line';
import { calledFor } from './Chairs';
import { DayStrip } from './Lanes';
import { useLive, useNow, useOpen } from './live';
import { Side } from './Side';
import { Do, Go } from './step-parts';
import { btn, Chip, cx, Panel, PanelHead, type Tone } from './ui';

export type CheckRow = {
  list: 'day' | 'report' | 'missed' | 'repeat'; id: string; open: string | null; pid: string; name: string; h1: string; age: number | null; sex: string | null; plan: string; price: number; payer: string | null; on: string; time: string; status: string; sure: boolean;
  arrived: string | null; tests: string | null; seen: string | null; done: string | null; centre_id: string; centre: string; late: boolean; due: string | null; desk: string | null; staff: string | null;
};
export type CheckDay = { at: string; day: string; today: string; can: boolean; days: { day: string; n: number }[]; numbers: { total: number; booked: number; here: number; report: number; done: number; missed: number; late: number }; found: { report: number; missed: number; repeat: number }; rows: CheckRow[] };

const WAY: ['arrived' | 'tests' | 'seen' | 'done', string][] = [['arrived', 'Here'], ['tests', 'Tests'], ['seen', 'Doctor'], ['done', 'Report given']];
/** Where a check stands, in words and as a colour. */
export function stateOf(r: Pick<CheckRow, 'status' | 'late' | 'sure' | 'on'>, today: string): { tone: Tone; word: string } {
  if (r.status === 'done') return { tone: 'none', word: 'Done' };
  if (r.status === 'no_show') return { tone: 'bad', word: 'Did not come' };
  if (r.status === 'reviewed') return { tone: 'warn', word: 'Give the report' };
  if (r.status === 'tests_done') return { tone: 'warn', word: 'Report awaited' };
  if (r.status === 'arrived') return { tone: 'good', word: 'Tests going on' };
  if (r.late) return { tone: 'bad', word: 'Not here yet' };
  return calledFor(r.on, today) && !r.sure ? { tone: 'warn', word: 'Not confirmed' } : { tone: 'none', word: r.sure ? 'Confirmed' : 'Booked' };
}
const NEXT: Record<string, [string, string]> = { booked: ['arrived', 'Is here'], arrived: ['tests_done', 'Tests done'], tests_done: ['done', 'Report given'], reviewed: ['done', 'Report given'] };

/** How far a check is: four dots, each with its time when it is done. */
function Way({ r }: { r: CheckRow }) {
  return (
    <ol className="flex w-full max-w-[21rem] items-start">{WAY.map(([k, l], i) => { const t = r[k]; const past = Boolean(t) || WAY.slice(i + 1).some(([x]) => r[x]); return (
      <li key={k} className="relative isolate flex-1 text-center">{i > 0 ? <span className={cx('absolute right-1/2 top-[7px] h-0.5 w-full', past ? 'bg-brand' : 'bg-slate-200')} aria-hidden /> : null}
        <span className={cx('relative z-[1] mx-auto grid h-4 w-4 place-items-center rounded-full border', past ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white')} aria-hidden>{past ? <Check className="h-2.5 w-2.5" strokeWidth={4} /> : null}</span>
        <span className={cx('mt-0.5 block whitespace-nowrap text-tiny leading-tight', past ? 'text-slate-700' : 'text-slate-500')}>{t ? <span data-keep-words>{dayWord(t) === dayWord(r.on) || daysFrom(t) === 0 ? clock(t) : dayMonth(t)}</span> : l}</span></li>); })}</ol>
  );
}

/** The health checks of a day: who comes, how far each one is, and one tap for the next step. Below: what is left over, and whose yearly check is due. */
export function HealthBoard({ first, centre, open: openAt, plans }: { first: CheckDay; centre: string | null; open: string | null; /** The reader may change plans and prices. */ plans: boolean }) {
  const router = useRouter(); const { data: d, load, stale } = useLive<CheckDay>(`/api/board?what=checks&day=${first.day}${centre ? `&centre=${centre}` : ''}`, first, 30); const [open, setOpen] = useOpen(openAt); const [rev, setRev] = useState(0); const now = useNow(d.at); const n = d.numbers;
  const day = d.rows.filter((r) => r.list === 'day'); const network = !centre && new Set(d.rows.map((r) => r.centre_id)).size > 1; const today = d.day === d.today; const groups = network ? Array.from(new Map(day.map((r) => [r.centre_id, r.centre])).entries()) : [['', '']];
  const saved = () => { window.dispatchEvent(new Event('h1:changed')); setRev((x) => x + 1); void load(); }; const pick = (r: CheckRow) => { if (r.open) setOpen(open === r.open ? null : r.open); else router.push(`/health-checks/${r.id}`); };
  const say: [number, string, boolean?][] = [[n.done, 'done'], [n.report, 'wait for the report'], [n.here, 'here now'], [n.late, 'not here yet', true], [n.missed, 'did not come', true]];
  const rest: { key: 'report' | 'missed' | 'repeat'; title: string; note: string; link: string }[] = [{ key: 'report', title: 'Reports not given yet', note: 'had their tests before today and wait for the report', link: 'reports not given yet' }, { key: 'missed', title: 'Need a new day', note: 'did not come and have nothing booked', link: 'need a new day' }, { key: 'repeat', title: 'Yearly check is due', note: 'had a check eleven months ago', link: 'due again this year' }];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1 className="text-xl font-semibold tracking-tight">Health checks</h1>
        <p className="text-grid text-slate-600"><span data-keep-words>{n.total}</span> <span>booked</span>{say.filter(([v]) => v > 0).map(([v, l, bad]) => <span key={l}>, <span className={bad ? 'font-medium text-red-700' : undefined}><span data-keep-words>{v}</span> <span>{l}</span></span></span>)}{stale ? <span className="ml-2 font-medium text-amber-800">No connection. The board may be old.</span> : null}</p>
        <div className="ml-auto flex flex-wrap gap-2">{plans ? <Link href="/settings/health-plans" className={btn('quiet')}>Plans and prices</Link> : null}{d.can ? <Link href="/health-checks/new" className={btn('main')}><Plus className="h-4 w-4" aria-hidden /><span>Book a health check</span></Link> : null}</div></div>
      <DayStrip days={d.days} day={d.day} onGo={(x) => router.push(`/health-checks?date=${x}`)} />
      {rest.some((s) => d.found[s.key] > 0) ? <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-grid">{rest.filter((s) => d.found[s.key] > 0).map((s) => <a key={s.key} href={`#${s.key}`} className="font-medium text-teal-800 underline underline-offset-2"><span data-keep-words>{d.found[s.key]}</span> <span>{s.link}</span></a>)}</p> : null}
      <div className={cx('mt-3 grid grid-cols-1 items-start gap-3', open && 'xl:grid-cols-[minmax(0,1fr)_372px]')}>
        <Panel className="overflow-hidden">
          {day.length === 0 ? <p className="px-4 py-12 text-center text-head font-semibold">No health check is booked on this day.</p> : (
            <table className="block w-full border-collapse text-left text-grid md:table">
              <thead className="hidden md:table-header-group"><tr className="border-b border-line bg-slate-50 text-xs text-slate-600">{([['Time', 86], ['Patient', 0], ['Plan', 0], ['How far', open ? 250 : 340], ['State', 130], ['', 120]] as const).map(([l, w], i) => <th key={i} style={w ? { width: w } : undefined} className="h-8 px-3 font-medium">{l}</th>)}</tr></thead>
              {groups.map(([gid, gname]) => (
                <tbody key={gid} className="block md:table-row-group">{network ? <tr className="block border-b border-line bg-slate-50 md:table-row"><th colSpan={6} scope="colgroup" className="block px-3 py-1 text-left text-xs font-semibold md:table-cell" data-keep-words>{place(gname)}</th></tr> : null}
                  {day.filter((r) => !network || r.centre_id === gid).map((r) => { const s = stateOf(r, d.today); const go = d.can && today ? NEXT[r.status] : undefined; return (
                    <tr key={r.id} className={cx('relative grid grid-cols-[62px_minmax(0,1fr)_auto] items-center gap-x-2 border-b border-line px-1 py-2 last:border-0 hover:bg-slate-50 md:table-row md:p-0', open && open === r.open && 'bg-teal-50')}>
                      <td className="whitespace-nowrap px-3 font-semibold tabular-nums max-md:px-2 md:table-cell md:h-12" data-keep-words>{clock(`${r.on}T${r.time}:00+05:30`)}</td>
                      <td className="min-w-0 px-3 max-md:px-0 md:table-cell"><button type="button" onClick={() => pick(r)} aria-pressed={open === r.open} className="block w-full text-left after:absolute after:inset-0"><b className="block truncate text-name font-semibold md:text-grid" data-keep-words>{plain(r.name)}</b><span className="block truncate text-xs text-slate-500" data-keep-words>{[sexAge(r.age, r.sex), r.h1].filter(Boolean).join(', ')}</span></button></td>
                      <td className="min-w-0 px-3 max-md:order-4 max-md:col-span-3 max-md:pl-[74px] max-md:text-xs md:table-cell"><span className="block truncate">{r.plan}</span><span className="block truncate text-xs text-slate-500" data-keep-words>{[formatRupees(r.price), r.payer].filter(Boolean).join(', ')}</span></td>
                      <td className="px-3 max-md:order-5 max-md:col-span-3 max-md:mt-2 md:table-cell"><Way r={r} /></td>
                      <td className="px-3 text-right max-md:px-2 md:table-cell md:text-left"><Chip tone={s.tone}><span>{s.word}</span></Chip></td>
                      <td className="px-3 max-md:order-6 max-md:col-span-3 max-md:mt-2 max-md:pl-[74px] md:table-cell md:text-right">{go ? <Do what="check" id={r.id} onDone={saved} className="relative z-10 inline-block max-md:w-full"><Go name="step" value={go[0]} kind="plain" small wide={false}>{go[1]}</Go></Do> : null}</td>
                    </tr>); })}
                </tbody>))}
            </table>)}
        </Panel>
        {open ? <Side key={open} id={open} rev={rev} row={null} run={false} onClose={() => setOpen(null)} onSaved={saved} onSkip={() => setOpen(null)} onOpen={setOpen} /> : null}
      </div>
      {rest.map((s) => { const list = d.rows.filter((r) => r.list === s.key); return list.length === 0 ? null : (
        <Panel key={s.key} id={s.key} className="mt-3 scroll-mt-20"><PanelHead title={s.title} note={<><span data-keep-words>{d.found[s.key]}</span> <span>{s.note}</span></>} />
          <ul className="cells grid sm:grid-cols-2 xl:grid-cols-4">{list.map((r) => { const since = s.key === 'report' ? r.tests ?? r.arrived ?? r.on : r.on; const late = s.key === 'report' ? daysFrom(since) <= -3 : r.due ? Date.parse(r.due) < now : false; return (
            <li key={s.key + r.id} className="bg-white"><button type="button" onClick={() => { pick(r); window.scrollTo({ top: 0 }); }} aria-pressed={open === r.open} className={cx('block w-full px-3 py-2 text-left hover:bg-slate-50', open === r.open && 'bg-teal-50')}><span className="flex items-baseline gap-2"><span className="truncate text-grid font-semibold" data-keep-words>{plain(r.name)}</span><span className={cx('ml-auto shrink-0 text-xs', late ? 'font-semibold text-red-700' : 'text-slate-600')} data-keep-words>{dayWord(since)}</span></span>
              <span className="block truncate text-xs text-slate-600"><span>{r.plan}</span>{r.payer || network ? <span data-keep-words>, {[r.payer, network ? place(r.centre) : null].filter(Boolean).join(', ')}</span> : null}</span></button></li>); })}</ul>
          {d.found[s.key] > list.length ? <p className="border-t border-line px-3 py-2 text-xs text-slate-600"><span>The longest waiting are shown first:</span> <span data-keep-words>{list.length} / {d.found[s.key]}</span></p> : null}</Panel>); })}
    </div>
  );
}
