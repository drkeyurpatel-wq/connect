import { ChevronRight } from 'lucide-react';
import Link from '@/components/shared/Link';
import { clock, dayWord } from '@/lib/due';
import { plain, stageLabel, stopOf } from '@/lib/line';
import { KIND, kindHref } from '@/lib/work';
import { cx } from './ui';

/** One thing that is open for a patient, with who has it. `may` false: the reader's desk does not work there and reads only that it is open. */
export type OpenThing = { kind: string; sid: string; stop: string; stage: string; what: string | null; late: boolean; desk: string | null; doctor?: string | null; token?: number | null; plan_on: string | null; at: string | null; may?: boolean; /** False: it belongs to another doctor, so its own page stays closed for this one. */ page?: boolean };
const upFirst = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

/** What is open for this patient, each with its place on the patient line, its day and the desk that has it. */
export function AlsoOpen({ rows, person }: { rows: OpenThing[]; /** The patient's chart, for things without a page of their own. */ person?: string | null }) {
  return (
    <ul className="mt-1 space-y-1">{rows.map((o) => {
      const href = o.may === false ? null : (o.page === false ? null : kindHref(o.kind, o.sid)) ?? (person ? `/people/${person}` : null);
      const body = (
        <><span className={cx('h-5 w-1 shrink-0 rounded-full', o.late ? 'bg-red-600' : 'bg-slate-300')} aria-hidden />
          <span className="min-w-0 flex-1"><span className="font-medium">{KIND[o.kind] ?? stopOf(o.stop)?.label}</span>{o.late ? <span className="sr-only"> late</span> : null}{o.what ? <span className="block truncate text-xs text-slate-600"><span>{plain(o.what)}</span></span> : null}
            {o.token || o.at || o.plan_on || o.doctor ? <span className="block text-xs text-slate-600" data-keep-words>{o.token ? <><b className="font-semibold text-slate-900"><span data-words>Token</span> {o.token}</b>{o.doctor && o.doctor !== o.what ? ', ' : ''}</> : o.at ? <><b className="font-medium text-slate-800"><span data-words>{upFirst(dayWord(o.at))}</span>, {clock(o.at)}</b>{o.doctor ? ', ' : ''}</> : o.plan_on ? <><b className="font-medium text-slate-800" data-words>{upFirst(dayWord(o.plan_on))}</b>{o.doctor ? ', ' : ''}</> : null}{o.doctor && !(o.token && o.doctor === o.what) ? plain(o.doctor) : null}</span> : null}</span>
          <span className="shrink-0 text-right text-xs text-slate-600"><span className="block">{stageLabel(o.stop, o.stage)}</span>{o.desk ? <span className="block text-tiny text-slate-500">{o.desk}</span> : null}</span></>);
      const look = 'flex items-center gap-2 rounded px-1 py-1 text-grid';
      return <li key={o.kind + o.sid}>{href ? <Link href={href} className={cx(look, 'hover:bg-slate-50')}>{body}<ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden /></Link> : <span className={look}>{body}</span>}</li>;
    })}</ul>
  );
}
