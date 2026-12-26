'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import Link from '@/components/shared/Link';
import { clock, daysFrom, dayWord } from '@/lib/due';
import { plain } from '@/lib/line';
import { OT_STATUS } from '@/lib/ot';
import { DayLanes, DayStrip, Legend, type Block, type Lane, type Look } from './Lanes';
import { useLive, useNow, useOpen } from './live';
import { Side } from './Side';
import { btn, cx, Panel, PanelHead } from './ui';

export type Op = { id: string; from: string; to: string; slot: string; status: string; doctor: string | null; emergency: boolean; late: boolean; over: boolean; /** A colleague's patient: the time is taken, nothing more is told. */ hidden?: true; pid?: string; name?: string | null; age?: number | null; sex?: string | null; what?: string; bed?: string | null; implant?: boolean | null; ready?: number | null };
export type Room = { id: string; name: string; kind: string; centre_id: string; centre: string; use: number | null; ops: Op[] };
type Keep = { id: string; name: string; what: string | null; doctor: string | null; planned_on: string; bed: string | null; urgency: string };
export type TheatreData = { at: string; day: string; today: string; rooms: Room[]; days: { day: string; n: number }[]; numbers: { total: number; done: number; running: number; late: number; not_ready: number }; to_book: Keep[]; can: boolean };

export { hour, hourOf, LOOK } from './Lanes';
/** The state of an operation as a colour, and as words for the second line. */
export function stateOf(o: Op & { moved?: boolean }): { look: Look; note: string; was?: string } {
  if (o.status === 'out') return { look: 'out', note: 'Done' };
  if (['in_ot', 'anaesthesia', 'started', 'ended'].includes(o.status)) return { look: o.over ? 'over' : 'going', note: o.over ? 'Over its time' : OT_STATUS[o.status] };
  if (o.late) return { look: 'late', note: 'Late, was', was: clock(o.slot) };
  if (o.moved) return { look: 'bad', note: 'Will start late, was', was: clock(o.slot) };
  if (o.status === 'sent_for') return { look: 'sent', note: 'Sent for' };
  if (o.hidden) return { look: 'booked', note: 'Booked' };
  if (o.implant === false) return { look: 'bad', note: 'Implant not here' };
  if (o.ready != null && o.ready < 100) return { look: 'bad', note: `Papers ${o.ready}%` };
  return { look: 'booked', note: o.bed ?? 'Not admitted yet' };
}

/** Puts every operation where it will really happen: after the one before it, and never in the past. This is what makes a late first case show up all day long. */
export function planned(ops: Op[], now: number | null): (Op & { moved?: boolean })[] {
  const today = now !== null; let free = now ?? 0; const out: (Op & { moved?: boolean })[] = [];
  for (const o of ops.filter((x) => x.status !== 'booked' && x.status !== 'sent_for')) { out.push(o); if (o.status !== 'out') free = Math.max(free, Date.parse(o.to)); }
  for (const o of ops.filter((x) => x.status === 'booked' || x.status === 'sent_for').sort((a, b) => a.slot.localeCompare(b.slot))) {
    const start = today ? Math.max(Date.parse(o.from), free) : Date.parse(o.from); const end = start + Date.parse(o.to) - Date.parse(o.from); free = end;
    out.push({ ...o, from: new Date(start).toISOString(), to: new Date(end).toISOString(), moved: start - Date.parse(o.from) > 15 * 60_000 });
  }
  return out;
}

/** The day in every theatre: one row a room, one block an operation, and the red line is now. Pressing a block opens the patient beside it. */
export function TheatreBoard({ first, centre, open: openAt }: { first: TheatreData; centre: string | null; open: string | null }) {
  const router = useRouter(); const { data: d, load, stale } = useLive<TheatreData>(`/api/board?what=theatre&day=${first.day}${centre ? `&centre=${centre}` : ''}`, first, 20); const [open, setOpen] = useOpen(openAt); const [rev, setRev] = useState(0);
  const clockNow = useNow(d.at); const network = !centre && new Set(d.rooms.map((r) => r.centre_id)).size > 1; const today = d.day === d.today; const rooms = d.rooms.map((r) => ({ ...r, ops: planned(r.ops, today ? clockNow : null) }));
  const go = (day: string) => router.push(`/ot?date=${day}`); const saved = () => { window.dispatchEvent(new Event('h1:changed')); setRev((n) => n + 1); void load(); };
  const lanes: Lane[] = rooms.map((r) => ({ id: r.id, name: r.name, centre_id: r.centre_id, centre: r.centre, late: 19, blocks: r.ops.map((o): Block => { const t = stateOf(o); return { id: o.id, from: o.from, to: o.to, at: o.slot, look: t.look, name: o.hidden ? null : o.name ?? null, what: o.what, doctor: o.doctor, note: t.note, was: t.was, mark: o.emergency, open: o.hidden ? null : `theatre:${o.id}` }; }) }));
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1 className="text-xl font-semibold tracking-tight">Theatre</h1>
        <p className="text-grid text-slate-600"><span data-keep-words>{d.numbers.total}</span> <span>{d.numbers.total === 1 ? 'operation' : 'operations'}</span>, <span data-keep-words>{d.numbers.done}</span> <span>done</span>, <span data-keep-words>{d.numbers.running}</span> <span>under way</span>{d.numbers.late ? <>, <span className="font-medium text-red-700"><span data-keep-words>{d.numbers.late}</span> <span>late</span></span></> : null}{stale ? <span className="ml-2 font-medium text-amber-800">No connection. The board may be old.</span> : null}</p>
        <div className="ml-auto flex flex-wrap gap-2"><Link href="/ot?list=1" className={btn('quiet')}>As a list</Link>{d.can ? <Link href="/ot/new" className={btn('main')}><Plus className="h-4 w-4" aria-hidden /><span>Book an operation</span></Link> : null}</div></div>
      <DayStrip days={d.days} day={d.day} onGo={go} />
      <div className={cx('mt-3 grid grid-cols-1 items-start gap-3', open && 'xl:grid-cols-[minmax(0,1fr)_372px]')}>
        <Panel>
          <Legend items={[['Booked', 'border-slate-300 bg-white'], ['Sent for', 'border-teal-600 bg-teal-50'], ['In theatre', 'border-teal-800 bg-brand'], ['Something is missing', 'border-amber-500 bg-amber-50'], ['Late', 'border-red-600 bg-red-50'], ['Over its time', 'border-red-800 bg-red-600'], ['Done', 'border-slate-300 bg-slate-100']]} />
          {d.rooms.length === 0 ? <p className="px-4 py-12 text-center text-head font-semibold">No theatre is set up here yet. An admin adds them in Settings.</p>
            : <DayLanes day={d.day} now={today ? clockNow : null} lanes={lanes} open={open} onOpen={(b) => setOpen(open === b.open ? null : b.open)} network={network} none="No operation is booked on this day." />}
        </Panel>
        {open ? <Side key={open} id={open} rev={rev} row={null} run={false} onClose={() => setOpen(null)} onSaved={() => saved()} onSkip={() => setOpen(null)} onOpen={setOpen} /> : null}
      </div>
      {d.to_book.length > 0 ? <Panel className="mt-3"><PanelHead title="To be booked" note={<><span data-keep-words>{d.to_book.length}</span> <span>have an admission date and no theatre yet</span></>} />
        <ul className="cells grid sm:grid-cols-2 xl:grid-cols-4">{d.to_book.slice(0, 24).map((k) => <li key={k.id} className="bg-white"><Link href={d.can ? `/ot/new?patient=c:${k.id}` : `/cases/${k.id}`} className="block px-3 py-2 hover:bg-slate-50"><span className="flex items-baseline gap-2"><span className="truncate text-grid font-semibold" data-keep-words>{k.name}</span><span className={cx('ml-auto shrink-0 text-xs', daysFrom(k.planned_on) <= 1 ? 'font-semibold text-red-700' : 'text-slate-600')} data-keep-words>{dayWord(k.planned_on)}</span></span><span className="block truncate text-xs text-slate-600" data-keep-words>{k.what}, {plain(k.doctor)}</span></Link></li>)}</ul></Panel> : null}
    </div>
  );
}
