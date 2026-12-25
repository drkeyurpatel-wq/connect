import Link from '@/components/shared/Link';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { getFilters } from '@/lib/filters';
import type { StaffRole } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { Line, type Stop } from './Line';
import { LineRows, type LineItem } from './LineRows';
import { PageHead } from './PageHead';
import { Empty, Failed, Go } from './Slip';
import { Tabs } from './Tabs';

type Now = { stops: Stop[]; beds: { free: number; total: number }; people: number; late: number; list: { total: number; rows: LineItem[] } };
export type Show = 'now' | 'late' | 'later';
const HOW = ['Every patient is on this line, at one of nine stops. The number is how many are there now.', 'Red says how many are late, or have nobody looking after them.', 'Tap a stop to see the patients, which desk has each one, and since when.'];

/** The whole hospital on one line: how many patients are at each stop, how many are late, and who has them. */
export async function HospitalNow({ role, stop, show, base }: { role: StaffRole | null; stop: string | null; show: Show; base: '/' | '/road' }) {
  const centre = role?.centre_id ?? getFilters().centre ?? null;
  const crm = createClient().schema('crm');
  const [{ data, error }, { data: mine }] = await Promise.all([
    crm.rpc('hospital_now', { p_centre: centre, p_stop: stop, p_show: show }),
    role ? crm.rpc('my_list', { p_role: role.role_id, p_centre: centre, p_tab: 'none' }) : Promise.resolve({ data: null }),
  ]);
  const h = data as Now | null;
  const c = (mine as { counts?: { now: number; up: number } } | null)?.counts;
  const here = h?.stops.find((s) => s.code === stop) ?? null;

  return (
    <div>
      <AutoRefresh seconds={60} />
      <PageHead title="Hospital now" how={{ id: 'road', steps: HOW }}
        sub={h ? <>{h.people} patients on the line{h.late > 0 ? <>, <span className="font-semibold text-red-700">{h.late} with something late</span></> : null}. <Link href="/beds" className="underline-offset-4 hover:underline">{h.beds.free} of {h.beds.total} beds free</Link></> : null}
        action={c && c.now + c.up > 0 ? <Go href={c.now > 0 ? '/work' : '/work?tab=up'} kind="plain"><span>Waiting for you</span><span className="ml-2 rounded-full bg-red-100 px-2 text-red-800">{c.now + c.up}</span></Go> : null} />
      {error || !h ? <Failed /> : (
        <>
          <div className="mt-6"><Line stops={h.stops} current={stop} base={base} /></div>
          {here ? (
            <section id="list" aria-labelledby="stop-title" className="mt-9 scroll-mt-20">
              <h2 id="stop-title" className="text-xl font-bold">{here.name}</h2>
              {here.help ? <p className="text-base text-slate-600">{here.help}</p> : null}
              <Tabs label={here.name} current={show} tabs={[
                { key: 'now', label: 'Now', href: `${base}?stop=${here.code}`, n: here.now }, { key: 'late', label: 'Late', href: `${base}?stop=${here.code}&show=late`, n: here.late, late: here.late },
                { key: 'later', label: 'Planned for later', href: `${base}?stop=${here.code}&show=later`, n: here.later }]} />
              {h.list.rows.length === 0 ? <Empty title="Nobody here">{show === 'late' ? 'Everyone at this stop is on time.' : null}</Empty> : <LineRows rows={h.list.rows} />}
            </section>
          ) : (
            <section aria-labelledby="late-title" className="mt-9">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="late-title" className="text-xl font-bold">Most late now</h2>
                {h.list.total > h.list.rows.length ? <Go href="/slipping" kind="plain">See everyone not followed up</Go> : null}
              </div>
              {h.list.rows.length === 0 ? <Empty title="Nothing is late">Every patient has a next step, and each one is on time.</Empty> : <LineRows rows={h.list.rows} />}
            </section>
          )}
        </>
      )}
    </div>
  );
}
