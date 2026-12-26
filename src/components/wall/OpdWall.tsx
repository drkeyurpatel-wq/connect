'use client';

import { DoorOpen, Ticket } from 'lucide-react';
import { plain } from '@/lib/line';
import { hourText, planRows, WALL_WORDS, type Call, type OpdWallData, type WallLang, type WallWords } from '@/lib/wall';
import { Dots, usePages, WallHead } from './parts';

/** A word in the first language of the screen, with the second one small beside it. */
function Two({ k, langs, className, small = 'text-[0.72em]' }: { k: keyof WallWords; langs: WallLang[]; className?: string; small?: string }) {
  return <span className={className}><span lang={langs[0]}>{WALL_WORDS[langs[0]][k]}</span>{langs[1] ? <span lang={langs[1]} className={`ml-[0.5em] font-normal opacity-75 ${small}`}>{WALL_WORDS[langs[1]][k]}</span> : null}</span>;
}

/** The waiting room: the token called last in large, and for every doctor who is inside and who comes next. Tokens and first letters only. */
export function OpdWall({ d, box, now, call, ring }: { d: OpdWallData; box: { w: number; h: number }; now: number; call: Call | null; /** This token was called a moment ago. */ ring: boolean }) {
  const langs = d.languages.length > 0 ? d.languages : (['en'] as WallLang[]); const upright = box.w < box.h; const strips = [...(d.missed.length > 0 ? ['missed' as const] : []), ...(d.later.length > 0 ? ['later' as const] : [])]; const rooms = d.doctors.some((x) => x.room);
  const top = upright ? 40 : 0; const room = box.h - 6 - 4.6 - 3.4 - 1.2 - top; const plan = planRows(d.doctors.length, room, 4.9, 10.5); const page = usePages(plan.pages); const shown = d.doctors.slice(page * plan.per, (page + 1) * plan.per); const strip = usePages(strips.length, 9);
  const cols = rooms ? 'minmax(0,1.35fr) 9rem 9.5rem minmax(0,1.5fr) 7rem' : 'minmax(0,1.35fr) 9.5rem minmax(0,1.6fr) 7rem'; const most = Math.max(2, Math.floor((box.w - (upright ? 0 : 40) - 4) * (rooms ? 0.27 : 0.34) / 7.4));
  return (
    <>
      <WallHead d={d} title={d.name ?? ''} now={now} />
      <div className={`flex min-h-0 flex-1 px-[2rem] ${upright ? 'flex-col' : ''}`}>
        <CallBox call={call} ring={ring} langs={langs} upright={upright} />
        <section className={`flex min-w-0 flex-1 flex-col ${upright ? 'mt-[1.2rem]' : 'ml-[2rem]'}`}>
          {d.doctors.length === 0 ? <div className="grid flex-1 place-items-center text-center"><Two k="nobody" langs={langs} className="text-[3rem] font-semibold" /></div> : (
            <>
              <div className="grid h-[3.4rem] shrink-0 items-center px-[1.2rem] text-[1.45rem] text-white/80" style={{ gridTemplateColumns: cols }}><Two k="doctor" langs={langs} />{rooms ? <Two k="room" langs={langs.slice(0, 1)} /> : null}<Two k="now" langs={langs.slice(0, 1)} /><Two k="next" langs={langs} /><span className="text-right"><Two k="waiting" langs={langs.slice(0, 1)} className="block text-[1.15rem] leading-[1.3rem]" /></span></div>
              <ul>{shown.map((x) => { const inside = x.now?.[0]; const lit = ring && call !== null && call.key.startsWith(`${x.id}:`); const area = langs[0] === 'gu' ? x.area_gu ?? x.area : langs[0] === 'hi' ? x.area_hi ?? x.area : x.area; return (
                <li key={x.id} className="pb-[0.6rem]" style={{ height: `${plan.h}rem` }}>
                  <div className={`grid h-full items-center rounded-[0.8rem] px-[1.2rem] ${lit ? 'bg-teal-700' : 'bg-white/10'}`} style={{ gridTemplateColumns: cols }}>
                    <span className="min-w-0 pr-[1rem]"><b className="block truncate text-[2rem] font-semibold leading-[2.5rem]">{plain(x.name)}</b>{area ? <span className="block truncate text-[1.25rem] leading-[1.7rem] text-white/80">{area}</span> : null}</span>
                    {rooms ? <span className="truncate pr-[0.6rem] text-[2.4rem] font-semibold">{x.room ?? '–'}</span> : null}
                    <span>{inside ? <span className="inline-block min-w-[6.4rem] rounded-[0.6rem] bg-white px-[0.6rem] text-center font-bold tabular-nums text-ink-950" style={{ fontSize: `${Math.min(4, plan.h * 0.5)}rem`, lineHeight: `${Math.min(4.8, plan.h * 0.62)}rem` }}>{inside.t}</span> : <span className="pl-[2.4rem] text-[2.4rem] text-white/60">–</span>}</span>
                    <span className="flex min-w-0 items-center overflow-hidden">{(x.next ?? []).slice(0, most).map((n) => <span key={n.t} className="mr-[0.7rem] flex shrink-0 items-baseline rounded-[0.5rem] bg-ink-950/60 px-[0.9rem] py-[0.35rem]"><b className="text-[2.3rem] font-semibold leading-[2.9rem] tabular-nums">{n.t}</b><span className="ml-[0.5rem] text-[1.2rem] text-white/80">{n.i}</span></span>)}</span>
                    <b className="text-right text-[2.3rem] font-semibold tabular-nums text-white/90">{x.n}</b>
                  </div>
                </li>); })}</ul>
            </>)}
        </section>
      </div>
      <footer className="flex h-[4.6rem] shrink-0 items-center px-[2rem] text-[1.5rem]">
        {strips[strip] === 'missed' ? <p className="flex min-w-0 items-center rounded-[0.5rem] bg-amber-400 px-[1rem] py-[0.35rem] font-semibold text-ink-950"><Two k="missed" langs={langs} className="truncate" />{d.missed.map((m) => <span key={`${m.name}${m.t}`} className="ml-[0.7rem] shrink-0 rounded-[0.4rem] bg-white px-[0.8rem] text-[1.9rem] font-bold leading-[2.6rem] tabular-nums">{m.t}</span>)}</p>
          : strips[strip] === 'later' ? <p className="min-w-0 truncate text-white/90"><Two k="later" langs={langs} className="mr-[1rem] font-semibold" />{d.later.map((l, i) => <span key={`${l.name}${l.from}`}>{i > 0 ? ', ' : ''}<b className="font-semibold">{plain(l.name)}</b> {langs[0] === 'en' ? `from ${hourText(l.from)}` : `${hourText(l.from)} ${WALL_WORDS[langs[0]].from}`}{l.room ? `, ${WALL_WORDS[langs[0]].room} ${l.room}` : ''}</span>)}</p> : null}
        <span className="ml-auto shrink-0 pl-[1rem]"><Dots n={plan.pages} at={page} /></span>
      </footer>
    </>
  );
}

/** The token that was called last, readable from the other end of the room. */
function CallBox({ call, ring, langs, upright }: { call: Call | null; ring: boolean; langs: WallLang[]; upright: boolean }) {
  const frame = `flex shrink-0 flex-col overflow-hidden rounded-[1.4rem] bg-white text-ink-950 ${upright ? 'h-[40rem] w-full' : 'mb-[0.6rem] w-[38rem]'} ${ring ? 'wall-ring' : ''}`;
  if (!call) return <div className={`${frame} items-center justify-center px-[3rem] text-center`}><Ticket className="h-[9rem] w-[9rem] text-brand" strokeWidth={1.25} aria-hidden /><p className="mt-[2rem] text-[3.2rem] font-semibold leading-[3.9rem]"><Two k="calm" langs={langs} className="block" small="mt-[0.6rem] block !ml-0 text-[0.62em]" /></p><p className="mt-[1.6rem] text-[1.7rem] leading-[2.5rem] text-slate-700"><Two k="calmText" langs={langs} className="block" small="mt-[0.8rem] block !ml-0 text-[0.85em]" /></p></div>;
  return (
    <div className={frame} role="status" aria-live="assertive">
      <p className="pt-[1.8rem] text-center text-[2.3rem] font-semibold leading-[3rem]"><Two k="called" langs={langs} /></p>
      <div className="flex flex-1 flex-col items-center justify-center"><p className="text-[1.9rem] leading-[2.4rem] text-slate-700"><Two k="token" langs={langs} /></p><p className="font-bold tabular-nums" style={{ fontSize: call.t > 99 ? '17rem' : '21rem', lineHeight: 0.95 }}>{call.t}</p></div>
      <div className="bg-brand px-[2rem] py-[1.4rem] text-white">{call.room ? <p className="flex items-center text-[4.4rem] font-bold leading-[5.2rem]"><DoorOpen className="mr-[1rem] h-[3.8rem] w-[3.8rem] shrink-0" strokeWidth={1.75} aria-hidden /><span className="mr-[1rem] text-[2.6rem] font-semibold"><Two k="room" langs={langs} small="block !ml-0 text-[0.62em] leading-[1.2em]" /></span><span className="min-w-0 truncate">{call.room}</span></p> : null}<p className="truncate text-[2.6rem] font-semibold leading-[3.4rem]">{plain(call.doctor)}</p></div>
    </div>
  );
}
