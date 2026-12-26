'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, Ban, Brush, CalendarRange, Clock3, DoorOpen, House, Lock, MonitorPlay, Plus, X } from 'lucide-react';
import Link from '@/components/shared/Link';
import type { OnTheWay } from '@/lib/coming';
import { daysFrom, dayWord, span } from '@/lib/due';
import { place, plain, sexAge } from '@/lib/line';
import { ComingList } from './Coming';
import { HospitalTab } from './HospitalRow';
import { useLive, useNow, useOpen } from './live';
import { Side } from './Side';
import { StepForm } from './StepBox';
import { btn, cx, Meter, Panel, PanelHead } from './ui';

export type Bed = { id: string; code: string; room: string | null; s: 'ready' | 'occupied' | 'cleaning' | 'reserved' | 'blocked' | 'maintenance'; since?: string; note?: string; adm?: string; go?: string; who?: string; age?: number; sex?: string; doctor?: string; day?: number; home?: string; leaving?: boolean; to_receive?: boolean; risk?: number; late?: boolean; on?: string; kase?: string };
type Ward = { id: string; name: string; kind: string; floor: string | null; centre_id: string; centre: string; beds: Bed[] };
type Want = { id: string; adm: string; pid: string; name: string; age: number | null; sex: string | null; what: string | null; doctor: string | null; type: string; needs: string; since: string; late: boolean | null; centre: string; bed: string | null; code: string | null; held: boolean };
type Keep = { id: string; person_id: string; name: string; what: string | null; doctor: string | null; planned_on: string; room_type: string | null };
export type BedData = {
  at: string; hospitals: { id: string; name: string; total: number; taken: number; free: number; cleaning: number; icu_free: number }[]; numbers: { free: number; taken: number; cleaning: number; kept: number; out: number; home_today: number; coming: number };
  /** Emergencies on their way. */ on_the_way: OnTheWay[]; wards: Ward[]; wants: Want[]; keep: Keep[]; can: { admit: boolean; beds: boolean };
};
const short = (name: string) => { const p = plain(name).split(/\s+/); return p.length > 1 ? `${p[0][0]}. ${p[p.length - 1]}` : p[0]; };
const LOOK: Record<Bed['s'], string> = {
  ready: 'border-teal-600 bg-white text-teal-800 hover:bg-teal-50', occupied: 'border-slate-300 bg-slate-100 text-slate-900 hover:border-slate-500', cleaning: 'border-amber-400 bg-amber-50 text-amber-900 hover:border-amber-600', reserved: 'border-sky-300 bg-sky-50 text-sky-900 hover:border-sky-600',
  blocked: 'border-slate-200 bg-[repeating-linear-gradient(135deg,#f1f5f9_0_5px,#e2e8f0_5px_10px)] text-slate-600', maintenance: 'border-slate-200 bg-[repeating-linear-gradient(135deg,#f1f5f9_0_5px,#e2e8f0_5px_10px)] text-slate-600',
};
/** Where a pressed bed leads: the stay, the discharge that is under way, or the bed itself. */
const openOf = (b: Bed) => (b.go ? `home:${b.go}` : b.adm && b.who ? `stay:${b.adm}` : `bed:${b.id}`);

/** One bed as it stands on the floor. Colour is the state, the mark says why, and words are there for the ones that need them. */
function BedCell({ b, now, on, onOpen }: { b: Bed; now: number; on: boolean; onOpen: (id: string) => void }) {
  const home = b.home ? daysFrom(b.home) : null; const taken = b.s === 'occupied';
  const line = b.s === 'ready' ? 'Free' : b.s === 'cleaning' ? span(now - Date.parse(b.since ?? '')) : b.s === 'blocked' || b.s === 'maintenance' ? 'Closed' : b.who ? short(b.who) : taken ? 'Taken' : 'Kept';
  return (
    <button type="button" onClick={() => onOpen(openOf(b))} aria-pressed={on} title={[b.code, b.who ? plain(b.who) : null, b.age ? sexAge(b.age, b.sex) : null, b.doctor ? plain(b.doctor) : null].filter(Boolean).join(', ')}
      className={cx('relative block h-[44px] w-full rounded border px-1.5 py-1 text-left leading-tight', LOOK[b.s], b.to_receive && 'border-amber-500 bg-amber-50', on && 'ring-2 ring-brand ring-offset-1')}>
      <span className="flex items-center justify-between gap-1"><span className="whitespace-nowrap text-xs font-semibold tabular-nums" data-keep-words>{b.code}</span>
        {b.s === 'cleaning' ? <Brush className={cx('h-3 w-3', b.late && 'text-red-700')} aria-hidden /> : b.s === 'reserved' ? <Lock className="h-3 w-3" aria-hidden /> : b.s === 'blocked' || b.s === 'maintenance' ? <Ban className="h-3 w-3" aria-hidden /> : b.s === 'ready' ? <Plus className="h-3 w-3" aria-hidden /> : b.leaving ? <DoorOpen className="h-3 w-3 text-brand" aria-hidden /> : home !== null && home <= 1 ? <House className={cx('h-3 w-3', home < 0 ? 'text-red-700' : home === 0 ? 'text-brand' : 'text-slate-400')} aria-hidden /> : null}</span>
      <span className={cx('block truncate text-tiny', taken ? 'text-slate-700' : b.late ? 'font-semibold text-red-700' : '')} data-keep-words={b.who || b.s === 'cleaning' ? true : undefined}>{line}</span>
      {taken && b.day ? <span className={cx('absolute bottom-0 left-0 h-[3px] rounded-b', b.late ? 'bg-red-600' : home !== null && home <= 0 ? 'bg-brand' : 'bg-slate-400')} style={{ width: `${Math.min(100, b.day * 12)}%` }} aria-hidden /> : null}
    </button>
  );
}

function WardBlock({ w, now, network, open, onOpen, only }: { w: Ward; now: number; network: boolean; open: string | null; onOpen: (id: string) => void; only: Bed['s'] | null }) {
  const usable = w.beds.filter((b) => b.s !== 'blocked' && b.s !== 'maintenance').length; const taken = w.beds.filter((b) => b.s === 'occupied' || b.s === 'reserved').length; const pc = usable ? (taken / usable) * 100 : 0; const beds = only ? w.beds.filter((b) => b.s === only) : w.beds;
  if (beds.length === 0) return null;
  return (
    <section className="min-w-0">
      <h3 className="flex items-center gap-2 text-grid"><span className="truncate font-semibold" data-keep-words>{w.name}</span><span className="truncate text-xs text-slate-500" data-keep-words>{[network ? place(w.centre) : null, w.floor].filter(Boolean).join(', ')}</span><span className="ml-auto whitespace-nowrap text-xs tabular-nums text-slate-600" data-keep-words>{taken} / {usable}</span><Meter v={pc} tone={pc > 95 ? 'bad' : pc > 85 ? 'warn' : 'none'} className="w-[48px]" /></h3>
      <div className="mt-1.5 grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-1.5">{beds.map((b) => <BedCell key={b.id} b={b} now={now} on={open === openOf(b)} onOpen={onOpen} />)}</div>
    </section>
  );
}

const TILES: { key: Bed['s'] | null; label: string; of: (n: BedData['numbers']) => number }[] = [{ key: 'ready', label: 'Free', of: (n) => n.free }, { key: 'occupied', label: 'Taken', of: (n) => n.taken }, { key: 'cleaning', label: 'Being cleaned', of: (n) => n.cleaning }, { key: 'reserved', label: 'Kept', of: (n) => n.kept }, { key: null, label: 'Going home today', of: (n) => n.home_today }, { key: null, label: 'Coming in today', of: (n) => n.coming }];

/** The floor as one picture: every bed of every ward, who needs one, and which bed fits. */
export function BedBoard({ first, centre, open: openAt, show, picker, wall }: { first: BedData; centre: string | null; open: string | null; show: Bed['s'] | null; picker: boolean; /** May see the picture for a wall. */ wall: boolean }) {
  const { data: d, load, stale } = useLive<BedData>(`/api/board?what=beds${centre ? `&centre=${centre}` : ''}`, first); const now = useNow(d.at); const [open, setOpen] = useOpen(openAt); const [rev, setRev] = useState(0); const [only, setOnly] = useState(show); const network = !centre && d.hospitals.length > 1;
  const bed = useMemo(() => (open?.startsWith('bed:') ? d.wards.flatMap((w) => w.beds.map((b) => ({ ...b, ward: w.name }))).find((b) => b.id === open.slice(4)) ?? null : null), [open, d.wards]);
  const saved = () => { window.dispatchEvent(new Event('h1:changed')); setRev((n) => n + 1); void load(); };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1 className="text-xl font-semibold tracking-tight">Beds</h1>{stale ? <span className="text-xs font-medium text-amber-800">No connection. The board may be old.</span> : null}
        <div className="ml-auto flex flex-wrap gap-2"><Link href="/inpatients" className={btn('quiet')}>Patients in bed</Link><Link href="/beds/forecast" className={cx(btn(), 'hidden sm:inline-flex')}><CalendarRange className="h-4 w-4" aria-hidden /><span>Next 7 days</span></Link>{centre && wall ? <Link href={`/beds/wall?centre=${centre}`} className={cx(btn(), 'hidden md:inline-flex')}><MonitorPlay className="h-4 w-4" aria-hidden /><span>Wall screen</span></Link> : null}<Link href="/admissions" className={btn()}>Coming in</Link>{d.can.admit ? <Link href="/admissions/direct" className={btn('main')}>Emergency or direct</Link> : null}</div></div>
      {picker && d.hospitals.length > 1 ? <div className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line lg:grid-cols-6">{d.hospitals.map((h) => { const pc = h.total ? (h.taken / h.total) * 100 : 0; return <HospitalTab key={h.id} id={h.id} on={h.id === centre}><span className="flex items-baseline justify-between gap-2 text-grid"><span className="truncate font-medium" data-keep-words>{place(h.name)}</span><span className="text-xs tabular-nums text-slate-600" data-keep-words>{h.taken} / {h.total}</span></span><Meter v={pc} tone={pc > 95 ? 'bad' : pc > 88 ? 'warn' : 'none'} className="mt-1.5" /><span className={cx('mt-1 block text-tiny', h.icu_free === 0 ? 'font-medium text-red-700' : 'text-slate-500')}>{h.icu_free === 0 ? 'no ICU bed free' : <><span data-keep-words>{h.icu_free}</span> <span>ICU free</span></>}</span></HospitalTab>; })}</div> : null}
      <ul className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-6">{TILES.map((t) => { const on = t.key !== null && only === t.key; const body = <><b className="block text-num font-semibold tabular-nums">{t.of(d.numbers)}</b><span className="block truncate text-xs text-slate-600">{t.label}</span></>; return <li key={t.label}>{t.key ? <button type="button" aria-pressed={on} onClick={() => setOnly(on ? null : t.key)} className={cx('block h-full w-full px-3 py-1.5 text-left', on ? 'bg-teal-50 shadow-[inset_0_-2px_0_#0f766e]' : 'bg-white hover:bg-slate-50')}>{body}</button> : <Link href={t.label === 'Coming in today' ? '/admissions' : '/discharge'} className="block h-full bg-white px-3 py-1.5 hover:bg-slate-50">{body}</Link>}</li>; })}</ul>

      <div className={cx('mt-3 grid grid-cols-1 items-start gap-3', open ? 'xl:grid-cols-[minmax(0,1fr)_372px]' : d.wants.length + d.keep.length + d.on_the_way.length > 0 ? 'xl:grid-cols-[300px_minmax(0,1fr)]' : '')}>
        {!open && d.wants.length + d.keep.length + d.on_the_way.length > 0 ? <div className="space-y-3">
          <ComingList rows={d.on_the_way} at={d.at} network={network} admit={d.can.admit} open={setOpen} />
          {d.wants.length > 0 ? <Panel><PanelHead title="Needs a bed now" note={<span data-keep-words>{d.wants.length}</span>} />
            <ul className="divide-y divide-line">{d.wants.map((w) => <li key={w.id} className="relative px-3 py-2 hover:bg-slate-50"><button type="button" onClick={() => setOpen(w.id)} className="block w-full text-left after:absolute after:inset-0"><span className="flex items-baseline gap-2"><span className="truncate text-grid font-semibold" data-keep-words>{w.name}</span><span className="shrink-0 text-tiny text-slate-500" data-keep-words>{sexAge(w.age, w.sex)}</span><span className={cx('ml-auto flex shrink-0 items-center gap-1 text-xs', w.late ? 'font-semibold text-red-700' : 'text-slate-600')} data-keep-words><Clock3 className="h-3 w-3" aria-hidden />{span(now - Date.parse(w.since))}</span></span><span className="block truncate text-xs text-slate-600" data-keep-words>{[w.what, plain(w.doctor), network ? place(w.centre) : null].filter(Boolean).join(', ')}</span></button>
              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs"><span className={cx('rounded px-1.5 py-px', w.type === 'emergency' ? 'bg-red-50 font-medium text-red-800' : 'bg-slate-100')}>{w.type === 'emergency' ? 'Emergency' : 'At the desk'}</span><ArrowRight className="h-3 w-3 shrink-0 text-slate-400" aria-hidden /><span className="rounded bg-slate-100 px-1.5 py-px">{w.needs}</span>{w.bed && d.can.admit ? <StepForm what="give_bed" id={w.adm} fields={{ bed: w.bed }} onDone={saved} className="relative z-10 ml-auto"><span>{w.held ? 'Admit to' : 'Give'}</span> <span data-keep-words>{w.code}</span></StepForm> : <span className={cx('ml-auto', !w.bed && 'font-medium text-red-700')}>{w.bed ? <span data-keep-words>{w.code}</span> : 'none free'}</span>}</div></li>)}</ul></Panel> : null}
          {d.keep.length > 0 ? <Panel><PanelHead title="Coming in, no bed kept" note={<span data-keep-words>{d.keep.length}</span>} />
            <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto">{d.keep.map((k) => <li key={k.id}><Link href={d.can.beds ? `/beds/keep/${k.id}` : `/cases/${k.id}`} className="block px-3 py-1.5 hover:bg-slate-50"><span className="flex items-baseline gap-2"><span className="truncate text-grid font-semibold" data-keep-words>{k.name}</span><span className="ml-auto shrink-0 text-xs text-slate-600" data-keep-words>{dayWord(k.planned_on)}</span></span><span className="flex items-baseline gap-2 text-xs text-slate-600"><span className="min-w-0 truncate" data-keep-words>{k.what}</span>{k.room_type ? <span className="ml-auto shrink-0">{k.room_type}</span> : null}</span></Link></li>)}</ul></Panel> : null}
        </div> : null}
        <Panel className="self-start">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-3 py-2 text-xs text-slate-600">{([['Free', 'border-teal-600 bg-white'], ['Patient', 'border-slate-300 bg-slate-100'], ['Being cleaned', 'border-amber-400 bg-amber-50'], ['Kept', 'border-sky-300 bg-sky-50'], ['Closed', 'border-slate-200 bg-slate-200']] as const).map(([k, c]) => <span key={k} className="flex items-center gap-1.5"><span className={cx('h-3 w-4 rounded-sm border', c)} aria-hidden /><span>{k}</span></span>)}<span className="ml-auto hidden 2xl:block">The bar is the days in bed. Teal goes home today, red is late for the next step.</span></div>
          {d.wards.length === 0 ? <p className="px-4 py-12 text-center text-head font-semibold">No beds are set up here yet. An admin adds wards and beds in Settings.</p> : <div className="grid gap-x-5 gap-y-4 p-3 2xl:grid-cols-2">{d.wards.map((w) => <WardBlock key={w.id + w.centre_id} w={w} now={now} network={network} open={open} onOpen={(id) => setOpen(id === open ? null : id)} only={only} />)}</div>}
        </Panel>
        {bed ? <BedSide b={bed} now={now} can={d.can.beds} onClose={() => setOpen(null)} onDone={saved} /> : open && !open.startsWith('bed:') ? <Side key={open} id={open} rev={rev} row={null} run={false} onClose={() => setOpen(null)} onSaved={() => saved()} onSkip={() => setOpen(null)} onOpen={setOpen} /> : null}
      </div>
    </div>
  );
}

/** A bed without a patient: what it is waiting for, and the one step. */
function BedSide({ b, now, can, onClose, onDone }: { b: Bed & { ward: string }; now: number; can: boolean; onClose: () => void; onDone: () => void }) {
  return (
    <aside aria-label={b.code} className="fixed inset-x-0 bottom-0 z-40 rounded-t-xl border border-line bg-white shadow-2xl xl:sticky xl:inset-auto xl:top-[calc(68px+var(--alerts,0px))] xl:z-10 xl:rounded-lg xl:shadow-none">
      <div className="flex items-start gap-3 border-b border-line p-3"><div className="min-w-0 flex-1"><h2 className="text-name font-semibold" data-keep-words>{b.code}</h2><p className="text-xs text-slate-600"><span data-keep-words>{b.ward}</span>{b.room ? <>, <span>{b.room}</span></> : null}</p></div><button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" aria-hidden /></button></div>
      <div className="space-y-2 p-3 text-grid">
        {b.s === 'cleaning' ? <p className={b.late ? 'font-semibold text-red-700' : ''}><span>Being cleaned for</span> <span>{span(now - Date.parse(b.since ?? ''))}</span></p> : b.s === 'reserved' ? <p><span>Kept for</span> <b className="font-semibold" data-keep-words>{b.who ?? '–'}</b>{b.on ? <span data-keep-words>, {dayWord(b.on)}</span> : null}</p> : b.s === 'ready' ? <p>This bed is free.</p> : b.s === 'occupied' ? <p>Another doctor’s patient is in this bed.</p> : <p><span>{b.s === 'maintenance' ? 'Under repair' : 'Kept empty'}</span>{b.note ? <span data-keep-words>: {b.note}</span> : null}</p>}
        {b.s === 'cleaning' && can ? <StepForm what="bed_ready" id={b.id} fields={{}} onDone={onDone} big>Bed is ready</StepForm> : null}
        {b.s === 'reserved' && b.kase ? <Link href={`/cases/${b.kase}`} className={cx(btn('plain', 'md'), 'w-full')}>Open the patient’s admission</Link> : null}
        <Link href={`/beds/${b.id}`} className={cx(btn(b.s === 'ready' && can ? 'main' : 'quiet', 'md'), 'w-full')}>{b.s === 'ready' && can ? 'Keep it for a patient' : 'Open the bed'}</Link>
      </div>
    </aside>
  );
}
