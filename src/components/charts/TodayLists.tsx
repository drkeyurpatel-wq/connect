import Link from '@/components/shared/Link';
import { formatTimeIST } from '@/lib/format';

export type Lists = {
  appointments: { id: string; at: string; name: string; doctor: string; status: string }[];
  theatre: { id: string; at: string; name: string; what: string; doctor: string; status: string }[];
  going_home: { id: string; at: string; name: string; status: string }[];
  late: { id: string; at: string; name: string; role: string }[];
};
type Which = keyof Lists;
const TITLE: Record<Which, [string, string]> = {
  appointments: ['Next appointments', '/appointments'], theatre: ['Theatre today', '/ot'], going_home: ['Going home', '/discharge'], late: ['Oldest late work', '/cockpit/late'],
};

/** Short lists for today, each row and the heading opening the full screen. */
export function TodayLists({ lists, show }: { lists: Lists; show: Which[] }) {
  return (
    <>
      {show.map((w) => {
        const [title, href] = TITLE[w]; const rows = lists[w] ?? [];
        return (
          <section key={w} className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4"><h3 className="text-sm font-semibold text-slate-900">{title}</h3><Link href={href} className="text-xs font-medium text-brand">See all ›</Link></div>
            {rows.length === 0 ? <p className="px-5 py-6 text-center text-xs text-slate-500">Nothing right now.</p> : (
              <ul className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const link = w === 'appointments' ? `/appointments/${r.id}` : w === 'theatre' ? `/ot/${r.id}` : w === 'going_home' ? `/inpatients/${r.id}` : '/cockpit/late';
                  const sub = 'doctor' in r ? ('what' in r ? `${r.what} · ${r.doctor}` : r.doctor) : 'role' in r ? r.role : 'Fit to go home';
                  return (
                    <li key={r.id}><Link href={link} className="flex items-center gap-3 px-5 py-2.5 hover:bg-slate-50">
                      <span className={`w-14 shrink-0 text-xs font-semibold tabular-nums ${w === 'late' ? 'text-red-700' : 'text-slate-900'}`}>{formatTimeIST(r.at)}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm text-slate-900" data-keep-words>{r.name}</span><span className="block truncate text-xs text-slate-500">{sub}</span></span>
                    </Link></li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}
