import { Banknote, BedDouble, Clock, MessageSquareWarning, ShieldAlert, Smile, Wrench, type LucideIcon } from 'lucide-react';
import Link from '@/components/shared/Link';
import { dayMonth, lasts } from '@/lib/due';
import type { Trouble } from '@/lib/feedback';
import { G_CATEGORY } from '@/lib/grievance';
import { Of } from './ui';

const N = ({ children }: { children: React.ReactNode }) => <b className="font-semibold" data-keep-words>{children}</b>;
const LOOK: Record<Trouble['k'], LucideIcon> = { left_late: Clock, step_late: Clock, requests_late: Wrench, complaint: MessageSquareWarning, grievance: MessageSquareWarning, operation_moved: ShieldAlert, insurer: Banknote, longer: BedDouble, beds: BedDouble, round: Smile };

/** One thing that went wrong, in words. Numbers and words stand in parts of their own, so the words can be translated. */
function Words({ t }: { t: Trouble }) {
  const n = t.n ?? 0;
  switch (t.k) {
    case 'left_late': return <><span>Waited</span> <N>{lasts(n)}</N> <span>to go home after the doctor said yes</span>{t.of ? <>, <span>planned</span> <span data-keep-words>{lasts(t.of)}</span></> : null}</>;
    case 'step_late': return <><span>{t.what}</span>: <N>{lasts(n)}</N> <span>longer than planned</span></>;
    case 'requests_late': return <><Of a={n} b={t.of ?? n} className="font-semibold" /> <span>requests from the bed were answered late</span></>;
    case 'complaint': return <><span>Complained on the ward</span>: <span>{G_CATEGORY[t.what ?? ''] ?? t.what}</span></>;
    case 'grievance': return <>{t.id ? <Link href={`/grievances/${t.id}`} className="font-medium text-teal-800 hover:underline">In the grievance register</Link> : <span>In the grievance register</span>}: <span>{G_CATEGORY[t.what ?? ''] ?? t.what}</span></>;
    case 'operation_moved': return n === 1 ? <span>The operation was called off and moved</span> : <><span>The operation was moved</span> <N>{n}</N> <span>{n === 1 ? 'time' : 'times'}</span></>;
    case 'insurer': return <><span>The insurer took</span> <N>{lasts(n * 60)}</N> <span>to approve</span></>;
    case 'longer': return <><span>Stayed</span> <N>{n}</N> <span>{n === 1 ? 'day longer than planned' : 'days longer than planned'}</span></>;
    case 'beds': return <><span>Was moved between</span> <N>{n}</N> <span>{n === 1 ? 'bed' : 'beds'}</span></>;
    case 'round': return <><span>Gave a low mark on the daily round</span>: <span>{G_CATEGORY[t.what ?? ''] ?? t.what}</span>, <N>{n}</N> <span>of 5</span></>;
  }
}

/** What the stay itself shows, for whoever is about to call or to look into it. */
export function Troubles({ rows, most = 6 }: { rows: Trouble[]; most?: number }) {
  return (
    <ul className="space-y-1.5 text-grid leading-snug">{rows.slice(0, most).map((t, i) => { const Icon = LOOK[t.k]; return (
      <li key={`${t.k}${i}`} className="flex gap-2"><Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ai-700" aria-hidden /><span className="min-w-0"><Words t={t} />{t.at ? <span className="text-slate-600" data-keep-words>, {dayMonth(t.at)}</span> : null}{t.note ? <span className="block break-words text-slate-600" data-keep-words>“{t.note}”</span> : null}</span></li>); })}</ul>
  );
}
