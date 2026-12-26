'use client';

import { BedDouble, HeartPulse, House, TriangleAlert } from 'lucide-react';
import { plain } from '@/lib/line';
import { BOARD_WORDS, hourText, planBeds, planStays, short, shortDoctor, type BedsWallData, type BoardWords, type StaysWallData, type WallBed, type WallStay } from '@/lib/wall';
import { Dots, Num, Nums, usePages, WallHead } from './parts';

const TILE: Record<WallBed['s'], string> = {
  ready: 'bg-emerald-400 text-ink-950', reserved: 'border-[0.18rem] border-dashed border-white/80 text-white', occupied: 'bg-ink-700 text-white', cleaning: 'bg-amber-400 text-ink-950',
  blocked: 'border-[0.12rem] border-white/35 text-white/80', maintenance: 'border-[0.12rem] border-white/35 text-white/80',
};
const Empty = ({ children }: { children: string }) => <div className="grid flex-1 place-items-center text-center"><p className="text-[2.6rem] font-semibold"><BedDouble className="mx-auto mb-[1.4rem] h-[6rem] w-[6rem] text-white/60" strokeWidth={1.25} aria-hidden />{children}</p></div>;

/** Every bed of the hospital (or of the wards of this screen) at once. Free beds stand out; a patient is two letters. */
export function BedsWall({ d, box, now }: { d: BedsWallData; box: { w: number; h: number }; now: number }) {
  const w = BOARD_WORDS[d.languages[0] ?? 'en']; const n = d.numbers; const side = 12; const width = box.w - 4 - side; const upright = box.w < box.h; const room = box.h - 6 - (upright ? 12 : 6.4) - 2.8; const plan = planBeds(d.wards.map((x) => x.beds.length), width, room); const page = usePages(plan.pages.length); const k = Math.max(0.8, Math.min(1.35, plan.h / 4.3, plan.w / 8.2));
  return (
    <>
      <WallHead d={d} title={d.name ?? w.beds} now={now} />
      {d.wards.length === 0 ? <Empty>{w.noBeds}</Empty> : <>
        <Nums upright={upright}><Num n={n.ready} label={w.free} mark="bg-emerald-400" /><Num n={n.home} label={w.home} mark="border-[0.2rem] border-emerald-400" />{n.coming === null ? null : <Num n={n.coming} label={w.coming} />}<Num n={n.cleaning} label={w.cleaning} mark="bg-amber-400" /><Num n={n.reserved} label={w.kept} mark="border-[0.18rem] border-dashed border-white/80" /><Num n={n.occupied} label={w.taken} mark="bg-ink-600" />{n.out > 0 ? <Num n={n.out} label={w.out} mark="border-[0.12rem] border-white/35" /> : null}</Nums>
        <div className="min-h-0 flex-1 px-[2rem] pt-[1.2rem]">{plan.pages[page]?.map((i) => { const x = d.wards[i]; const free = x.beds.filter((b) => b.s === 'ready').length;
          // A long bed number and the two letters have to stand beside each other: the first line of this ward gets smaller where they would not.
          const fit = Math.min(1, (plan.w - 0.9) / ((0.74 * Math.max(...x.beds.map((b) => b.c.length)) + 1.45) * 1.4 * k)); return (
          <section key={x.name + i} className="mb-[0.9rem] flex"><h2 className="shrink-0 pr-[1rem]" style={{ width: `${side}rem` }}><span className="line-clamp-2 text-[1.45rem] font-semibold leading-[1.8rem]">{x.name}</span><span className="block text-[1.2rem] leading-[1.6rem] text-white/85"><b className={free > 0 ? 'font-semibold text-emerald-300' : 'font-semibold'}>{free}</b> {w.free.toLowerCase()} / {x.beds.length}</span></h2>
            <ul className="grid min-w-0 flex-1" style={{ gridTemplateColumns: `repeat(${plan.cols},minmax(0,1fr))`, gap: '0.5rem' }}>{x.beds.map((b) => (
              <li key={b.c} className={`flex min-w-0 flex-col justify-center overflow-hidden rounded-[0.5rem] ${upright ? 'px-[0.45rem]' : 'px-[0.6rem]'} ${TILE[b.s]} ${b.home ? 'shadow-[inset_0_0_0_0.22rem_#34d399]' : ''}`} style={{ height: `${plan.h}rem` }}>
                <span className="flex items-baseline justify-between" style={{ fontSize: `${1.4 * k * fit}rem`, lineHeight: `${1.85 * k}rem` }}><b className="shrink-0 font-bold tabular-nums">{b.c}</b>{b.i ? <span className="ml-[0.2rem] min-w-0 truncate text-[0.72em]">{short(b.i)}</span> : null}</span>
                <span className="truncate" style={{ fontSize: `${1.12 * k}rem`, lineHeight: `${1.5 * k}rem` }}><Second b={b} w={w} /></span></li>))}</ul></section>); })}</div>
        <footer className="flex h-[2.8rem] shrink-0 items-center px-[2rem]"><span className="ml-auto"><Dots n={plan.pages.length} at={page} /></span></footer></>}
    </>
  );
}
/** The second line of a bed: what is special about it today, else the day of the stay. */
function Second({ b, w }: { b: WallBed; w: BoardWords }) {
  if (b.s === 'ready') return <b className="font-semibold">{w.free}</b>; if (b.s === 'cleaning') return <>{w.clean}</>; if (b.s === 'reserved') return <>{w.kept}</>; if (b.s !== 'occupied') return <>{w.out}</>;
  if (b.op) return <b className="flex items-center font-semibold"><HeartPulse className="mr-[0.3rem] h-[1.1em] w-[1.1em] shrink-0" aria-label={w.theatre} />{hourText(b.op)}</b>; if (b.home) return <b className="font-semibold text-emerald-300">{w.home}</b>;
  return b.d ? <span className="text-white/85">{w.day} {b.d}</span> : <span className="text-white/85">{w.taken}</span>;
}

/** Every patient in bed, by ward and bed, with what is special today. No flag about money or about who the patient is. */
export function StaysWall({ d, box, now }: { d: StaysWallData; box: { w: number; h: number }; now: number }) {
  const w = BOARD_WORDS[d.languages[0] ?? 'en']; const n = d.numbers; const upright = box.w < box.h; const room = box.h - 6 - (upright ? 12 : 6.4) - 2.8 - 1; const total = d.wards.reduce((s, x) => s + x.rows.length + 1, 0);
  const wide = upright ? 1 : 2; const big = total <= wide * Math.floor(room / 3.3); const columns = big ? (upright || total <= Math.floor(room / 3.6) ? 1 : 2) : upright ? 2 : 3; const line = big ? Math.min(4.2, Math.max(3.3, room / Math.ceil((total + columns) / columns))) : 2.6; const lines = Math.floor(room / line); const pages = planStays(d.wards, lines, columns); const page = usePages(pages.length);
  // A mark that nearly everybody carries tells nothing: then only the number on top says it.
  const plans = n.no_plan * 3 <= n.all;
  return (
    <>
      <WallHead d={d} title={d.name ?? w.stays} now={now} />
      {n.all === 0 ? <Empty>{w.noStays}</Empty> : <>
        <Nums upright={upright}><Num n={n.all} label={w.inBed} /><Num n={n.critical} label={w.critical} loud={n.critical > 0} /><Num n={n.op} label={w.theatre} mark="bg-white" /><Num n={n.home} label={w.home} mark="bg-emerald-400" /><Num n={n.long} label={w.long} mark="bg-amber-400" /><Num n={n.no_plan} label={w.noPlan} /></Nums>
        <div className="grid min-h-0 flex-1 px-[2rem] pt-[1.2rem]" style={{ gridTemplateColumns: `repeat(${columns},minmax(0,1fr))`, columnGap: '1.6rem' }}>{pages[page]?.map((col, ci) => (
          <ul key={ci} className="min-w-0">{col.map((c, i) => (c.ward !== undefined
            ? <li key={`w${i}`} className="flex items-center border-b border-white/30 text-[1.4rem] font-semibold" style={{ height: `${line}rem` }}><span className="truncate">{c.ward}</span><span className="ml-[0.7rem] font-normal text-white/80">{c.n}</span></li>
            : <Stay key={d.wards[c.of].rows[c.row].c + i} s={d.wards[c.of].rows[c.row]} w={w} line={line} plans={plans} narrow={upright && columns === 2} />))}</ul>))}</div>
        <footer className="flex h-[2.8rem] shrink-0 items-center px-[2rem]"><span className="ml-auto"><Dots n={pages.length} at={page} /></span></footer></>}
    </>
  );
}
function Stay({ s, w, line, plans, narrow }: { s: WallStay; w: BoardWords; line: number; plans: boolean; narrow: boolean }) {
  const k = Math.min(1.35, line / 2.7) * (narrow ? 0.92 : 1); const marks = Number(!!s.critical) + Number(!!s.op) + Number(!!s.home); const mark = 'ml-[0.4rem] flex shrink-0 items-center rounded-[0.35rem] px-[0.6rem] font-semibold';
  return (
    <li className="flex items-center border-b border-white/10" style={{ height: `${line}rem`, fontSize: `${1.4 * k}rem` }}>
      <b className="w-[4.3em] shrink-0 truncate font-bold tabular-nums">{s.c}</b><span className="w-[2.5em] shrink-0 truncate">{short(s.i)}</span>
      <span className="min-w-0 flex-1 truncate text-white/80">{narrow ? (marks > 1 ? '' : shortDoctor(plain(s.dr ?? ''))) : plain(s.dr ?? '')}</span>
      {s.critical ? <span className={`${mark} bg-red-600`}><TriangleAlert className="mr-[0.4rem] h-[1em] w-[1em]" aria-hidden />{w.report}</span> : null}
      {s.op ? <span className={`${mark} bg-white text-ink-950`}><HeartPulse className="mr-[0.4rem] h-[1em] w-[1em]" aria-hidden />{s.op.s === 'planned' ? hourText(s.op.at) : s.op.s === 'now' ? w.inTheatre : w.operated}</span> : null}
      {s.home ? <span className={`${mark} bg-emerald-400 text-ink-950`}><House className="mr-[0.4rem] h-[1em] w-[1em]" aria-hidden />{w.going}</span> : null}
      {s.late ? <span className="ml-[0.7rem] shrink-0 font-semibold text-red-300">{s.late} {w.late}</span> : null}{plans && s.no_plan ? <span className="ml-[0.7rem] shrink-0 text-amber-300">{w.noPlan}</span> : null}
      <span className={`ml-[0.7rem] w-[3.4em] shrink-0 text-right tabular-nums ${s.long ? 'font-semibold text-amber-300' : 'text-white/90'}`}>{s.d}{s.of ? ` / ${s.of}` : ''}</span>
    </li>
  );
}
