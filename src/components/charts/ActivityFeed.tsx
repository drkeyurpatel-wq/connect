import Link from '@/components/shared/Link';
import { Activity, BedDouble, CalendarCheck, HeartPulse, LogIn, LogOut, MessageSquareWarning, Scissors, Star, Stethoscope, UserPlus } from 'lucide-react';
import { eventLabel } from '@/lib/event-labels';

type Item = { id: string; name: string; at: string; person_id: string | null; first_name: string | null };
const ICON: [RegExp, typeof Activity, string][] = [
  [/^lead\./, UserPlus, 'bg-teal-50 text-teal-700'], [/^appointment\./, CalendarCheck, 'bg-sky-50 text-sky-700'], [/^opd\./, Stethoscope, 'bg-emerald-50 text-emerald-700'],
  [/^admission\.|^patient\.arrived/, LogIn, 'bg-indigo-50 text-indigo-700'], [/^ot\./, Scissors, 'bg-violet-50 text-violet-700'], [/^discharge\.|^patient\.left/, LogOut, 'bg-sky-50 text-sky-700'],
  [/^grievance\.|^complaint\.|^followup\.red|^readmission/, MessageSquareWarning, 'bg-orange-50 text-orange-700'], [/^feedback\.|^review\./, Star, 'bg-amber-50 text-amber-700'],
  [/^health_check\.|^daycare\.|^camp\./, HeartPulse, 'bg-rose-50 text-rose-700'], [/^bed\./, BedDouble, 'bg-teal-50 text-teal-700'],
];

function ago(at: string, now: number): string {
  const m = Math.max(0, Math.round((now - new Date(at).getTime()) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

/** What has just happened across the patient journey, newest first, each line opening the patient. */
export function ActivityFeed({ items, canOpen, now }: { items: Item[]; canOpen: boolean; now: number }) {
  return (
    <section className="card overflow-hidden">
      <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4">
        <span className="relative flex h-2 w-2" aria-hidden><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:animate-none" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" /></span>
        <h3 className="text-sm font-semibold text-slate-900">Just happened</h3>
        <span className="ml-auto text-xs text-slate-500">last 7 days</span>
      </div>
      {items.length === 0 ? <p className="px-5 py-6 text-center text-xs text-slate-500">Nothing yet.</p> : (
        <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
          {items.map((e) => {
            const [, Icon, chip] = ICON.find(([re]) => re.test(e.name)) ?? [/./, Activity, 'bg-slate-100 text-slate-700'];
            const body = (
              <span className="flex items-start gap-3 px-5 py-3">
                <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${chip}`}><Icon className="h-4 w-4" aria-hidden /></span>
                <span className="min-w-0 flex-1"><span className="block text-sm text-slate-900">{eventLabel(e.name)}</span>
                  <span className="block text-xs text-slate-500">{e.first_name ? <span data-keep-words>{e.first_name} · </span> : null}{ago(e.at, now)}</span></span>
              </span>
            );
            return <li key={e.id}>{canOpen && e.person_id ? <Link href={`/people/${e.person_id}`} className="block hover:bg-slate-50">{body}</Link> : body}</li>;
          })}
        </ul>
      )}
    </section>
  );
}
