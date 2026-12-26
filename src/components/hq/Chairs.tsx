'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import Link from '@/components/shared/Link';
import { dayWord } from '@/lib/due';
import { place, plain } from '@/lib/line';
import { DayLanes, DayStrip, Legend, type Block, type Lane, type Look } from './Lanes';
import { useLive, useNow, useOpen } from './live';
import { Side } from './Side';
import { btn, cx, Panel, PanelHead } from './ui';

type Sit = { id: string; from: string; to: string; slot: string; status: string; doctor: string | null; since: string | null; late: boolean; over: boolean; /** A colleague's patient: the chair is taken, nothing more is told. */ hidden?: true; pid?: string; name?: string | null; what?: string; n?: number; of?: number; sure?: boolean; open?: string | null };
type Again = { open: string; pid: string; name: string; what: string | null; n: number | null; of: number | null; was: string | null; doctor: string | null; centre: string; desk: string | null; staff: string | null; due: string | null };
export type ChairDay = {
  at: string; day: string; today: string; can: boolean; chairs: { id: string; name: string; kind: string; centre_id: string; centre: string; list: Sit[] }[]; days: { day: string; n: number }[];
  numbers: { total: number; booked: number; here: number; chair: number; done: number; missed: number; late: number; unsure: number }; again: { n: number; list: Again[] };
};
/** "3 / 6" for the third of six sessions; nothing for a session that stands alone. */
export const turn = (n?: number | null, of?: number | null) => (n && of && of > 1 ? `${n} / ${of}` : '');

/** The patients of tomorrow are called this morning: only from then on "not confirmed" means something. */
export const calledFor = (day: string, today: string) => day === new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** The state of a session as a colour and in words. */
export function seat(s: Sit, ahead: boolean): { look: Look; note: string } {
  if (s.status === 'done') return { look: 'out', note: 'Done' };
  if (s.status === 'no_show') return { look: 'out', note: 'Did not come' };
  if (s.status === 'in_chair') return { look: s.over ? 'over' : 'going', note: s.over ? 'Over its time' : 'In the chair' };
  if (s.status === 'arrived') return { look: 'sent', note: 'Here, waiting' };
  if (s.late) return { look: 'late', note: 'Not here yet' };
  if (s.hidden) return { look: 'booked', note: 'Booked' };
  return ahead && !s.sure ? { look: 'bad', note: 'Not confirmed' } : { look: 'booked', note: s.sure ? 'Confirmed' : 'Booked' };
}
/** Whoever did not come gave the chair free: when somebody else sits there now, only that one is drawn. */
export const drawn = (list: Sit[]) => list.filter((s) => s.status !== 'no_show' || !list.some((o) => o.id !== s.id && o.status !== 'no_show' && o.from < s.to && o.to > s.from));

/** The day of every day-care chair. Pressing a session opens the patient beside it, with the next step. Below: who has to be given a new day. */
export function ChairBoard({ first, centre, open: openAt }: { first: ChairDay; centre: string | null; open: string | null }) {
  const router = useRouter(); const { data: d, load, stale } = useLive<ChairDay>(`/api/board?what=chairs&day=${first.day}${centre ? `&centre=${centre}` : ''}`, first, 30); const [open, setOpen] = useOpen(openAt); const [rev, setRev] = useState(0); const now = useNow(d.at);
  const network = !centre && new Set(d.chairs.map((c) => c.centre_id)).size > 1; const today = d.day === d.today; const n = d.numbers;
  const lanes: Lane[] = d.chairs.map((c) => ({ id: c.id, name: c.name, centre_id: c.centre_id, centre: c.centre, blocks: drawn(c.list).map((s): Block => { const t = seat(s, calledFor(d.day, d.today)); return { id: s.id, from: s.from, to: s.to, at: s.slot, look: t.look, name: s.hidden ? null : s.name ?? null, what: [turn(s.n, s.of), s.what].filter(Boolean).join(', '), doctor: s.doctor, note: t.note, open: s.open ?? null, href: s.hidden ? undefined : `/daycare/${s.id}` }; }) }));
  const pick = (b: Block) => { if (b.open) setOpen(open === b.open ? null : b.open); else if (b.href) router.push(b.href); }; const saved = () => { window.dispatchEvent(new Event('h1:changed')); setRev((x) => x + 1); void load(); };
  const say: [number, string, boolean?][] = [[n.done, 'done'], [n.chair, 'in the chair'], [n.here, 'waiting'], [n.late, 'not here yet', true], [n.missed, 'did not come', true]];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1 className="text-xl font-semibold tracking-tight">Day-care</h1>
        <p className="text-grid text-slate-600"><span data-keep-words>{n.total}</span> <span>{n.total === 1 ? 'session' : 'sessions'}</span>{say.filter(([v]) => v > 0).map(([v, l, bad]) => <span key={l}>, <span className={bad ? 'font-medium text-red-700' : undefined}><span data-keep-words>{v}</span> <span>{l}</span></span></span>)}{calledFor(d.day, d.today) && n.unsure > 0 ? <>, <span className="font-medium text-amber-800"><span data-keep-words>{n.unsure}</span> <span>not confirmed</span></span></> : null}
          {d.again.n > 0 ? <>. <a href="#again" className="font-medium text-teal-800 underline underline-offset-2"><span data-keep-words>{d.again.n}</span> <span>need a new day</span></a></> : null}{stale ? <span className="ml-2 font-medium text-amber-800">No connection. The board may be old.</span> : null}</p>
        {d.can ? <Link href="/daycare/new" className={cx(btn('main'), 'ml-auto')}><Plus className="h-4 w-4" aria-hidden /><span>Book a session</span></Link> : null}</div>
      <DayStrip days={d.days} day={d.day} onGo={(day) => router.push(`/daycare?date=${day}`)} />
      <div className={cx('mt-3 grid grid-cols-1 items-start gap-3', open && 'xl:grid-cols-[minmax(0,1fr)_372px]')}>
        <Panel>
          <Legend items={[['Booked', 'border-slate-300 bg-white'], ...(d.day > d.today ? (calledFor(d.day, d.today) ? ([['Not confirmed', 'border-amber-500 bg-amber-50']] as const) : []) : ([['Here, waiting', 'border-teal-600 bg-teal-50'], ['In the chair', 'border-teal-800 bg-brand'], ['Not here yet', 'border-red-600 bg-red-50'], ['Over its time', 'border-red-800 bg-red-600'], ['Done', 'border-slate-300 bg-slate-100']] as const))]} />
          {d.chairs.length === 0 ? <p className="px-4 py-12 text-center text-head font-semibold">No day-care chair is set up here yet. An admin adds them in Settings.</p>
            : <DayLanes day={d.day} now={today ? now : null} lanes={lanes} open={open} onOpen={pick} network={network} low={d.chairs.length > 10} last={19} none="No session is booked on this day." />}
        </Panel>
        {open ? <Side key={open} id={open} rev={rev} row={null} run={false} onClose={() => setOpen(null)} onSaved={saved} onSkip={() => setOpen(null)} onOpen={setOpen} /> : null}
      </div>
      {d.again.n > 0 ? (
        <Panel id="again" className="mt-3 scroll-mt-20"><PanelHead title="Need a new day" note={<><span data-keep-words>{d.again.n}</span> <span>missed a session or had it cancelled, and nothing is booked in its place</span></>} />
          <ul className="cells grid sm:grid-cols-2 xl:grid-cols-4">{d.again.list.map((a) => { const late = a.due ? Date.parse(a.due) < now : false; return (
            <li key={a.open} className="bg-white"><button type="button" onClick={() => { setOpen(a.open); window.scrollTo({ top: 0 }); }} aria-pressed={open === a.open} className={cx('block w-full px-3 py-2 text-left hover:bg-slate-50', open === a.open && 'bg-teal-50')}><span className="flex items-baseline gap-2"><span className="truncate text-grid font-semibold" data-keep-words>{plain(a.name)}</span>{a.was ? <span className={cx('ml-auto shrink-0 text-xs', late ? 'font-semibold text-red-700' : 'text-slate-600')}><span>missed</span> <span data-keep-words>{dayWord(a.was)}</span></span> : null}</span>
              <span className="block truncate text-xs text-slate-600" data-keep-words>{[turn(a.n, a.of), a.what, plain(a.doctor), network ? place(a.centre) : null].filter(Boolean).join(', ')}</span></button></li>); })}</ul>
          {d.again.n > d.again.list.length ? <p className="border-t border-line px-3 py-2 text-xs text-slate-600"><span>The longest waiting are shown first:</span> <span data-keep-words>{d.again.list.length} / {d.again.n}</span></p> : null}</Panel>) : null}
    </div>
  );
}
