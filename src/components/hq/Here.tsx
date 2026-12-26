import { MapPin, MessagesSquare } from 'lucide-react';
import { clock } from '@/lib/due';
import { plain, type Here } from '@/lib/line';
import { cx } from './ui';

/** Where a patient is at this moment: in the OPD, in a bed, or in the day-care. */
export function HereWord({ h }: { h: Here }) {
  return h.place === 'opd' ? <><span>OPD, token</span> <span data-keep-words>{h.spot}</span></> : h.place === 'bed' ? <><span>Bed</span> <span data-keep-words>{h.spot}</span></> : h.place === 'check' ? <span>Health check</span> : <span>Day-care</span>;
}

/** On a row of a list: this patient is in the hospital right now. */
export function HereChip({ h, className }: { h: Here; className?: string }) {
  return <span className={cx('inline-flex max-w-full items-center gap-1 rounded bg-emerald-100 px-1.5 text-xs font-semibold leading-[18px] text-emerald-900', className)} title={[plain(h.doctor ?? ''), h.since ? clock(h.since) : ''].filter(Boolean).join(', ')}><MapPin className="h-3 w-3 shrink-0" aria-hidden /><span className="truncate"><span className="sr-only">Here now</span> <HereWord h={h} /></span></span>;
}

const STATUS: Record<string, string> = { waiting: 'waiting for', vitals_done: 'waiting for', in_consult: 'with', consult_done: 'has seen' };
/** In the panel of a patient whose step is somewhere else on the line: the patient is in the house, so nobody has to call. */
export function HereBar({ h, talk }: { h: Here & { status?: string; ward?: string }; talk: boolean }) {
  return (
    <div role="status" className="flex items-start gap-2 border-b border-emerald-200 bg-emerald-50 px-3 py-2 text-grid text-emerald-950"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden />
      <p className="min-w-0"><b className="font-semibold">In the hospital now</b>: <HereWord h={h} />{h.ward ? <span data-keep-words>, {h.ward}</span> : null}{h.doctor && h.place === 'opd' ? <>, <span>{STATUS[h.status ?? ''] ?? 'waiting for'}</span> <span data-keep-words>{plain(h.doctor)}</span></> : null}{h.since && h.place === 'opd' ? <>, <span>since</span> <span data-keep-words>{clock(h.since)}</span></> : null}
        {talk ? <span className="block">Speak to the patient there. No need to call.</span> : null}</p></div>
  );
}

/** Another desk is waiting to speak to this patient. Now is the moment: the patient is in the house. */
export function Wanted({ calls, className }: { calls: { desk: string; staff: string | null }[]; className?: string }) {
  return <div className={cx('flex items-start gap-2 bg-teal-50 px-3 py-2 text-grid text-teal-950', className)}><MessagesSquare className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><p><b className="font-semibold">Wants to speak to this patient today</b>: {calls.map((c, i) => <span key={c.desk}>{i > 0 ? '; ' : ''}<span>{c.desk}</span>{c.staff ? <span data-keep-words> ({plain(c.staff)})</span> : null}</span>)}</p></div>;
}
