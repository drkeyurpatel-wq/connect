import Link from '@/components/shared/Link';
import { dayName } from '@/lib/due';
import { cx, Meter, Panel, PanelHead, type Tone } from './ui';

export type BedDay = { day: string; cap: number; stays: number; planned: number; usual: number; in: number; out: number };
export type BedPlace = { id: string; name: string; days: BedDay[] };
export type BedPick = { way: string; day: string; at: string | null };
type To = (p: { way: string; day: string; at: string | null }) => string;

const used = (d: BedDay) => d.stays + d.planned + d.usual;
export const shareOf = (d: BedDay) => (d.cap > 0 ? Math.round((used(d) / d.cap) * 100) : 0);
export const fullness = (d: BedDay, full: number): Tone => (used(d) > d.cap ? 'bad' : shareOf(d) >= full ? 'warn' : 'none');
/** Every hospital added up. */
export const allOf = (places: BedPlace[]): BedPlace => ({ id: '', name: 'All hospitals', days: (places[0]?.days ?? []).map((d, i) => places.reduce((s, h) => { const x = h.days[i]; return { day: d.day, cap: s.cap + x.cap, stays: s.stays + x.stays, planned: s.planned + x.planned, usual: s.usual + x.usual, in: s.in + x.in, out: s.out + x.out }; }, { day: d.day, cap: 0, stays: 0, planned: 0, usual: 0, in: 0, out: 0 })) });
const INK: Record<string, string> = { bad: 'text-red-700', warn: 'text-amber-800', none: 'text-slate-900' };

/** Who comes and who goes home on one day of one hospital. Each number opens its patients below. */
function Moves({ d, at, pick, to, own }: { d: BedDay; at: string | null; pick: BedPick; to: To; own: boolean }) {
  const one = (way: 'in' | 'out', n: number, words: string) => {
    const on = pick.way === way && pick.day === d.day && pick.at === at; const text = <><span aria-hidden>{way === 'in' ? '+' : '−'}{n}</span><span className="sr-only">{n} {words}</span></>; const look = cx('inline-flex h-11 min-w-9 items-center justify-center rounded px-1.5 tabular-nums lg:h-6 lg:min-w-0', on && 'bg-teal-700 font-semibold text-white');
    return own || n === 0 ? <span className={cx(look, 'text-slate-600')}>{text}</span> : <Link scroll={false} href={to({ way, day: d.day, at })} aria-current={on ? 'true' : undefined} className={cx(look, !on && 'text-teal-800 underline decoration-teal-300 underline-offset-2 hover:bg-teal-50')}>{text}</Link>;
  };
  return <span className="inline-flex items-center gap-0.5">{one('in', d.in, 'coming in')}{one('out', d.out, 'going home')}</span>;
}

/** The next seven days, one line for each hospital. On a phone one card for each hospital, with a line for each day. */
export function BedWeek({ places, full, pick, to, own }: { places: BedPlace[]; full: number; pick: BedPick; to: To; own: boolean }) {
  const lines = places.length > 1 ? [allOf(places), ...places] : places; const days = places[0]?.days ?? [];
  return (
    <>
      <Panel className="mt-3 hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[940px] border-collapse text-grid">
          <thead><tr className="border-b border-line bg-slate-50 text-left text-xs text-slate-600"><th scope="col" className="h-9 pl-3 font-medium">Hospital</th><th scope="col" className="px-2 text-right font-medium">Beds</th>{days.map((d) => <th scope="col" key={d.day} className="px-2 font-medium">{dayName(d.day)}</th>)}</tr></thead>
          <tbody>{lines.map((h) => (
            <tr key={h.id || 'all'} className={cx('border-b border-line last:border-0', !h.id && 'bg-slate-50/70')}>
              <th scope="row" className="whitespace-nowrap py-1.5 pl-3 pr-2 text-left font-semibold">{h.id ? <span data-keep-words>{h.name.replace(/^Health1 /, '')}</span> : h.name}</th><td className="px-2 text-right tabular-nums text-slate-600">{h.days[0]?.cap ?? 0}</td>
              {h.days.map((d) => { const t = fullness(d, full); return (
                <td key={d.day} className={cx('min-w-[104px] border-l border-line px-2 py-1.5 align-top', t === 'bad' && 'bg-red-50', t === 'warn' && 'bg-amber-50')} title={`${d.stays} in bed now stay, ${d.planned} booked, about ${d.usual} come on top as usual`}>
                  <span className="flex items-baseline justify-between gap-1"><b className={cx('font-semibold tabular-nums', INK[t])}>{shareOf(d)}%</b><span className="text-xs tabular-nums text-slate-600">{used(d)}</span></span>
                  <Meter v={Math.min(100, shareOf(d))} tone={t} className="my-0.5" /><Moves d={d} at={h.id || null} pick={pick} to={to} own={own} />
                </td>); })}
            </tr>))}</tbody>
        </table>
      </Panel>
      <div className="mt-3 space-y-3 lg:hidden">{lines.map((h) => (
        <Panel key={h.id || 'all'}><PanelHead title={h.id ? h.name.replace(/^Health1 /, '') : h.name} note={<><span data-keep-words>{h.days[0]?.cap ?? 0}</span> <span>{(h.days[0]?.cap ?? 0) === 1 ? 'bed' : 'beds'}</span></>} />
          <ul className="divide-y divide-line text-grid">{h.days.map((d) => { const t = fullness(d, full); return (
            <li key={d.day} className={cx('flex items-center gap-2 px-3', t === 'bad' && 'bg-red-50', t === 'warn' && 'bg-amber-50')}><span className="w-[84px] shrink-0">{dayName(d.day)}</span><span className="min-w-0 flex-1"><Meter v={Math.min(100, shareOf(d))} tone={t} /></span><b className={cx('w-11 shrink-0 text-right font-semibold tabular-nums', INK[t])}>{shareOf(d)}%</b><Moves d={d} at={h.id || null} pick={pick} to={to} own={own} /></li>); })}</ul>
        </Panel>))}</div>
    </>
  );
}
