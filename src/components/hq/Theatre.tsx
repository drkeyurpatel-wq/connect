import Link from '@/components/shared/Link';
import { cx } from './ui';

export type Op = { id: string; from: number; to: number; who: string; what: string; doctor: string; state: 'booked' | 'ready' | 'going' | 'over' | 'done' | 'emergency' | 'notready'; href?: string; note?: string };
export type Room = { id: string; name: string; use: number; ops: Op[] };
const LOOK: Record<Op['state'], string> = {
  done: 'border-slate-300 bg-slate-100 text-slate-500', going: 'border-teal-700 bg-brand text-white', over: 'border-red-700 bg-red-600 text-white', ready: 'border-teal-600 bg-teal-50 text-teal-950', booked: 'border-slate-300 bg-white text-slate-800', notready: 'border-amber-500 bg-amber-50 text-amber-950', emergency: 'border-red-600 bg-red-50 text-red-900',
};
const hour = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}`;

/** The day in every theatre: one row a room, one block an operation, and the red line is now. */
export function TheatreDay({ rooms, from = 8, to = 21, now }: { rooms: Room[]; from?: number; to?: number; now?: number }) {
  const x = (h: number) => `${((h - from) / (to - from)) * 100}%`; const hours = Array.from({ length: to - from }, (_, i) => from + i);
  return (
    <div className="min-w-[62rem]">
      <div className="flex border-b border-line text-tiny text-slate-500"><span className="w-28 shrink-0" /><div className="relative h-6 flex-1">{hours.map((h) => <span key={h} className="absolute top-1" style={{ left: x(h) }}>{hour(h)}</span>)}</div></div>
      {rooms.map((r) => (
        <div key={r.id} className="flex border-b border-line last:border-0">
          <div className="flex w-28 shrink-0 flex-col justify-center border-r border-line px-2.5 py-1"><span className="truncate text-grid font-semibold">{r.name}</span><span className={cx('text-tiny tabular-nums', r.use < 50 ? 'text-amber-800' : 'text-slate-500')}>{r.use}% used</span></div>
          <div className="relative h-[52px] flex-1">
            {hours.slice(1).map((h) => <span key={h} className="absolute inset-y-0 w-px bg-line" style={{ left: x(h) }} aria-hidden />)}
            {r.ops.map((o) => {
              const body = <><span className="block truncate text-xs font-semibold leading-tight">{o.who}</span><span className="block truncate text-tiny leading-tight opacity-90">{o.what}</span><span className="block truncate text-tiny leading-tight opacity-75">{o.note ?? o.doctor}</span></>;
              const cls = cx('absolute inset-y-[3px] overflow-hidden rounded border-l-[3px] border-y border-r px-1.5 py-px', LOOK[o.state]); const style = { left: x(o.from), width: `calc(${((o.to - o.from) / (to - from)) * 100}% - 2px)` };
              return o.href ? <Link key={o.id} href={o.href} className={cls} style={style} title={`${o.who}, ${o.what}, ${o.doctor}`}>{body}</Link> : <span key={o.id} className={cls} style={style}>{body}</span>;
            })}
            {now ? <span className="absolute inset-y-0 z-10 w-0.5 bg-red-600" style={{ left: x(now) }} aria-hidden /> : null}
          </div>
        </div>
      ))}
    </div>
  );
}
