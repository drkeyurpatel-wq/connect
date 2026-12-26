'use client';

import { CircleCheck, UserCheck } from 'lucide-react';
import { place, plain, STOPS } from '@/lib/line';
import { bedTone, lateTone, limitsOf, over, theatreTone, type Limits, type LimitTone } from '@/lib/tones';
import { planRows, type CommandWallData, type EventWallData, type WallHospital } from '@/lib/wall';
import { grouped, untilWhen, type Warning } from '@/lib/watch';
import { Dots, Num, Nums, usePages, WallHead } from './parts';

const TONE: Record<LimitTone, string> = { bad: 'bg-red-600 text-white', warn: 'bg-amber-400 text-ink-950', none: 'text-white' };
const mins = (v: number | null) => (v === null ? '–' : v < 90 ? `${v} min` : `${(v / 60).toFixed(1).replace(/\.0$/, '')} h`);
const many = (n: number) => n.toLocaleString('en-IN');

/** The line of the patients across the screen: as thick as the number of patients, with those who are late and those who are lost on the way. */
function WallLine({ d, height, small }: { d: CommandWallData; height: number; small: boolean }) {
  const n = STOPS.length; const w = 1000 / n; const max = Math.max(1, ...STOPS.map((s) => d.stops[s.key]?.n ?? 0)); const half = (v: number) => (8 + 34 * Math.sqrt(v / max)) / 2; const mid = 24; const at = (i: number) => w * (i + 0.5);
  return (
    <div className="relative shrink-0" style={{ height: `${height}rem` }}>
      <svg className="absolute left-0 top-[2.2rem] h-[5.6rem] w-full" viewBox="0 0 1000 80" preserveAspectRatio="none" aria-hidden>
        {STOPS.slice(0, -1).map((s, i) => { const a = half(d.stops[s.key]?.n ?? 0); const b = half(d.stops[STOPS[i + 1].key]?.n ?? 0); const x = at(i); const y = at(i + 1); const c = (y - x) / 2; return <path key={s.key} d={`M${x} ${mid - a} C${x + c} ${mid - a} ${y - c} ${mid - b} ${y} ${mid - b} L${y} ${mid + b} C${y - c} ${mid + b} ${x + c} ${mid + a} ${x} ${mid + a} Z`} fill={i % 2 ? '#2dd4bf' : '#26c6b2'} opacity={0.9} />; })}
        {STOPS.slice(0, -1).map((s, i) => { const loss = d.lost[s.key]; if (!loss) return null; const t = Math.max(3, loss / 3.5); const x = at(i) + w * 0.36; const y = mid + half(d.stops[s.key]?.n ?? 0) - 3; return <path key={s.key} d={`M${x} ${y} C${x + 12} ${y} ${x + 15} ${y + 10} ${x + 15} 80 L${x + 15 + t} 80 C${x + 15 + t} ${y + 8} ${x + 12 + t} ${y - 2} ${x + 5} ${y - 2} Z`} fill={loss > 25 ? '#f87171' : '#5b8f8a'} />; })}
      </svg>
      <ol className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${n},minmax(0,1fr))` }}>{STOPS.map((s) => { const x = d.stops[s.key]; const hot = (x?.late ?? 0) >= 3 && (x?.late ?? 0) * 3 > (x?.n ?? 0); const loss = d.lost[s.key]; return (
        <li key={s.key} className="relative text-center"><span className={`block truncate leading-[2rem] text-white/90 ${small ? 'text-[1rem] tracking-[-0.04em]' : 'text-[1.35rem]'}`}>{s.label}</span>
          <span className="absolute left-0 right-0 top-[5.7rem]"><b className={`block font-semibold leading-[2.9rem] tabular-nums ${small ? 'text-[1.9rem]' : 'text-[2.5rem]'}`}>{many(x?.n ?? 0)}</b><span className={`block leading-[1.7rem] tabular-nums ${small ? 'text-[1.05rem]' : 'text-[1.25rem]'} ${hot ? 'font-semibold text-red-300' : 'text-white/80'}`}>{x?.late ? `${many(x.late)} late` : 'on time'}</span></span>
          {loss ? <span className={`absolute left-full top-[7.9rem] z-10 w-[9rem] -translate-x-1/2 font-semibold ${small ? 'text-[1rem]' : 'text-[1.15rem]'} ${loss > 25 ? 'text-red-300' : 'text-teal-200'}`} style={{ marginLeft: '-0.3rem' }}>{loss}%{small ? '' : ' lost'}</span> : null}</li>); })}</ol>
    </div>
  );
}

type Cell = { head: string; v: string; sub?: string; t: LimitTone };
/** The figures of one hospital with their colour, for the table and for the tiles. */
const cellsOf = (h: WallHospital, lim: Limits): Cell[] => { const full = h.beds.total ? h.beds.taken / h.beds.total : 0; const late = (k: string): Cell['t'] => lateTone(h.n[k]); const lateOf = (k: string) => (h.n[k]?.late ? `${h.n[k]?.late} late` : undefined); return [
  { head: 'First call', v: mins(h.first_call), t: over(h.first_call, lim.call) }, { head: 'OPD wait', v: mins(h.opd_wait), t: over(h.opd_wait, lim.opd, 1.6) }, { head: 'Tests open', v: many(h.n.tests?.n ?? 0), sub: lateOf('tests'), t: late('tests') }, { head: 'Surgery, no date', v: many(h.undated.n), sub: h.undated.late ? `${h.undated.late} late` : undefined, t: lateTone(h.undated) },
  { head: 'With insurer', v: many(h.n.insurance?.n ?? 0), sub: lateOf('insurance'), t: late('insurance') }, { head: 'Beds free', v: many(h.beds.free), sub: `of ${h.beds.total}`, t: bedTone(full, lim.beds) }, { head: 'ICU free', v: h.beds.icu_all ? String(h.beds.icu) : '–', t: h.beds.icu_all && h.beds.icu === 0 ? 'bad' : h.beds.icu_all && h.beds.icu === 1 ? 'warn' : 'none' },
  { head: 'Theatre', v: `${h.theatre.done} / ${h.theatre.total}`, sub: h.theatre.late ? `${h.theatre.late} late` : undefined, t: theatreTone(h.theatre.late, lim.ot) }, { head: 'Fit, still here', v: String(h.fit), t: over(h.fit, 2, 2.5) }, { head: 'Surgery lost', v: h.lost === null ? '–' : `${h.lost}%`, t: over(h.lost, lim.lost, 1.2) }]; };

/** The command room: one glance tells where patients wait, which hospital is off its limits, and who has it in hand. Numbers only: no patient, no amount. */
export function CommandWall({ d, box, now }: { d: CommandWallData; box: { w: number; h: number }; now: number }) {
  const upright = box.w < box.h; const lim = limitsOf(d.limits ?? {}); const one = d.hospitals.length === 1 ? d.hospitals[0] : null; const watch = grouped(d.watch); const line = 12; const body = box.h - 6 - (upright ? 12 : 6.4) - line - 2.8 - 1.4;
  const hosp = upright ? Math.max(24, body * 0.52) : body; const rows = planRows(d.hospitals.length, hosp - 3.4, 4.2, 6.4); const page = usePages(rows.pages); const shown = d.hospitals.slice(page * rows.per, (page + 1) * rows.per);
  const warn = planRows(watch.length, (upright ? body - hosp - 1.4 : body) - 3.4, 6.4, 8.4); const wp = usePages(warn.pages, 14); const warnings = watch.slice(wp * warn.per, (wp + 1) * warn.per);
  return (
    <>
      <WallHead d={d} title={d.name ?? 'Command centre'} now={now} />
      <Nums upright={upright}><Num n={d.people} label="patients on the line" /><Num n={d.late} label="late for their next step" mark={d.late > 0 ? 'bg-red-500' : 'bg-emerald-400'} /><Num n={d.undated} label="advised surgery, no date" /><Num n={d.free} label="beds free" mark="bg-emerald-400" />{d.icu === null ? null : <Num n={d.icu} label="ICU beds free" mark="bg-emerald-400" />}<Num n={d.done} label="steps done today" /></Nums>
      <div className="mt-[1.2rem] px-[2rem]"><WallLine d={d} height={line} small={upright} /></div>
      <div className={`flex min-h-0 flex-1 px-[2rem] ${upright ? 'flex-col' : ''}`}>
        <section className={upright ? '' : 'mr-[1.6rem] min-w-0 flex-1'}>{one ? <One h={one} d={d} lim={lim} height={hosp} /> : <Table rows={shown} lim={lim} h={rows.h} small={upright} />}</section>
        <section className={`min-w-0 ${upright ? 'mt-[1.4rem]' : 'w-[39rem] shrink-0'}`}>
          <h2 className="flex h-[3.4rem] items-center text-[1.5rem] font-semibold">Needs attention<span className="ml-[0.7rem] font-normal text-white/80">{watch.length}</span><span className="ml-auto"><Dots n={warn.pages} at={wp} /></span></h2>
          {watch.length === 0 ? <p className="flex items-center rounded-[0.7rem] bg-white/10 px-[1.4rem] py-[1.4rem] text-[1.6rem]"><CircleCheck className="mr-[1rem] h-[2.6rem] w-[2.6rem] text-emerald-300" aria-hidden />Nothing is off its limit.</p> : <ul>{warnings.map((w) => <Warn key={w.code} w={w} h={warn.h} one={one !== null} now={now} />)}</ul>}
        </section>
      </div>
      <footer className="flex h-[2.8rem] shrink-0 items-center px-[2rem] text-[1.2rem] text-white/85">{(d.today ?? []).filter((t) => t.n !== null).slice(0, upright ? 2 : 4).map((t) => <span key={t.code} className="mr-[2rem] shrink-0 whitespace-nowrap">{t.name} <b className="font-semibold text-white">{many(t.n ?? 0)}</b>{t.usual ? `, usually ${many(t.usual)} by now` : ''}</span>)}<span className="ml-auto"><Dots n={rows.pages} at={page} /></span></footer>
    </>
  );
}

function Table({ rows, lim, h, small }: { rows: WallHospital[]; lim: Limits; h: number; small: boolean }) {
  const heads = rows[0] ? cellsOf(rows[0], lim).map((c) => c.head) : []; const cols = `${small ? 11.5 : 13.5}rem repeat(${heads.length},minmax(0,1fr))`;
  return (
    <>
      <div className="grid h-[3.4rem] items-center text-center leading-[1.35rem] text-white/85" style={{ gridTemplateColumns: cols, fontSize: small ? '1rem' : '1.15rem' }}><span className="text-left">Hospital</span>{heads.map((x) => <span key={x} className="px-[0.2rem]">{x}</span>)}</div>
      <ul>{rows.map((r) => (
        <li key={r.id} className="pb-[0.5rem]" style={{ height: `${h}rem` }}><div className="grid h-full items-center rounded-[0.6rem] bg-white/10 text-center" style={{ gridTemplateColumns: cols }}>
          <span className="min-w-0 pl-[1rem] text-left"><b className={`block truncate font-semibold leading-[2.1rem] ${small ? 'text-[1.4rem]' : 'text-[1.6rem]'}`}>{place(r.name)}</b><span className="block text-[1.15rem] leading-[1.5rem] text-white/80">{many(r.late)} late</span></span>
          {cellsOf(r, lim).map((c) => <span key={c.head} className="px-[0.2rem]"><span className={`inline-block rounded-[0.4rem] px-[0.3rem] py-[0.25rem] tabular-nums ${small ? 'min-w-[4rem]' : 'min-w-[4.6rem]'} ${TONE[c.t]}`}><b className={`block whitespace-nowrap font-semibold leading-[1.8rem] ${small ? 'text-[1.2rem]' : 'text-[1.5rem]'}`}>{c.v}</b>{c.sub ? <span className={`block whitespace-nowrap leading-[1.3rem] ${small ? 'text-[0.95rem]' : 'text-[1.05rem]'}`}>{c.sub}</span> : null}</span></span>)}</div></li>))}</ul>
    </>
  );
}

/** One hospital: its figures as tiles, and what every desk has to do today. */
function One({ h, d, lim, height }: { h: WallHospital; d: CommandWallData; lim: Limits; height: number }) {
  const desks = (d.desks ?? []).slice(0, 12); const tile = Math.min(7.4, (height - 3.4 - 5.4) / 2 - 0.6 - (desks.length > 0 ? 4 : 0)); const lines = Math.ceil(desks.length / 3); const room = height - 3.4 - 2 * (tile + 0.6) - 3; const each = Math.max(2.4, Math.min(3.4, room / Math.max(1, lines)));
  return (
    <>
      <h2 className="flex h-[3.4rem] items-center text-[1.5rem] font-semibold">This hospital now</h2>
      <ul className="grid grid-cols-5" style={{ gap: '0.6rem' }}>{cellsOf(h, lim).map((c) => <li key={c.head} className={`flex flex-col justify-center rounded-[0.6rem] px-[1rem] ${c.t === 'none' ? 'bg-white/10' : TONE[c.t]}`} style={{ height: `${tile}rem` }}><span className="block truncate text-[1.2rem] leading-[1.6rem]">{c.head}</span><b className="block whitespace-nowrap text-[2.4rem] font-semibold leading-[2.8rem] tabular-nums">{c.v}</b>{c.sub ? <span className="block text-[1.15rem] leading-[1.5rem]">{c.sub}</span> : null}</li>)}</ul>
      {desks.length > 0 ? <><h3 className="flex h-[3rem] items-end pb-[0.4rem] text-[1.3rem] font-semibold">Work by desk, late of all</h3><ul className="grid grid-cols-3" style={{ columnGap: '1.6rem' }}>{desks.map((k) => <li key={k.name} className="flex items-center border-b border-white/15 text-[1.35rem]" style={{ height: `${each}rem` }}><span className="min-w-0 flex-1 truncate">{k.name.length > 20 ? k.name.split(' / ')[0] : k.name}</span><span className={`ml-[0.6rem] tabular-nums ${k.late > 0 ? 'font-semibold text-red-300' : 'text-emerald-300'}`}>{k.late > 0 ? many(k.late) : 'on time'}</span><span className="ml-[0.5rem] w-[4rem] text-right tabular-nums text-white/80">/ {many(k.n)}</span></li>)}</ul></> : null}
    </>
  );
}

function Warn({ w, h, one, now }: { w: Warning; h: number; one: boolean; now: number }) {
  const has = w.places.filter((p) => p.given);
  return (
    <li className="pb-[0.5rem]" style={{ height: `${h}rem` }}><div className={`flex h-full flex-col justify-center rounded-[0.6rem] border-l-[0.6rem] bg-white/10 px-[1.1rem] ${w.serious ? 'border-red-500' : 'border-amber-400'}`}>
      <p className="line-clamp-2 text-[1.4rem] font-semibold leading-[1.75rem]">{w.text}</p>
      <p className="truncate text-[1.2rem] leading-[1.65rem] text-white/85">{one ? w.advice : w.places.slice(0, 4).map((p) => [p.name, p.says].filter(Boolean).join(' ')).join(', ')}{!one && w.places.length > 4 ? ` +${w.places.length - 4}` : ''}</p>
      {has.length > 0 ? <p className="flex items-center truncate text-[1.2rem] font-semibold leading-[1.65rem] text-emerald-300"><UserCheck className="mr-[0.5rem] h-[1.4rem] w-[1.4rem] shrink-0" aria-hidden /><span className="truncate">{one ? `In hand: ${plain(has[0].given?.who ?? '')}, ${untilWhen(has[0].given?.due ?? null, now)}` : `In hand at ${has.map((p) => p.name).join(', ')}`}</span></p> : null}</div></li>
  );
}

/** The desk of an event: how many have come. */
export function EventWall({ d, now }: { d: EventWallData; now: number }) {
  const share = d.registered > 0 ? Math.min(100, Math.round((d.came / d.registered) * 100)) : 0;
  return (
    <>
      <WallHead d={d} title={d.title} now={now} />
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-[2rem] text-center">
        <p className="text-[2.8rem] font-semibold leading-[3.6rem]">Arrived today</p><p className="text-[22rem] font-bold leading-[0.95] tabular-nums" role="status">{many(d.today)}</p>
        <p className="mt-[1.6rem] text-[2rem] text-white/90"><b className="font-semibold text-white">{many(d.hour)}</b> in the last hour</p>
        <div className="mt-[2.6rem] w-full max-w-[64rem]"><div className="h-[1.4rem] overflow-hidden rounded-full bg-white/15"><div className="h-full bg-teal-400" style={{ width: `${share}%` }} /></div><p className="mt-[1rem] text-[1.8rem]"><b className="font-semibold">{many(d.came)}</b> of {many(d.registered)} registered delegates have come so far</p></div>
      </div>
    </>
  );
}
