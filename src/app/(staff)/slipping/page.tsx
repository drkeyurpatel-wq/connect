import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { LineRows, type LineItem } from '@/components/line/LineRows';
import { PageHead } from '@/components/line/PageHead';
import { Empty, Failed } from '@/components/line/Slip';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Data = { desks: { code: string; name: string; n: number }[]; stops: { code: string; name: string; n: number }[]; people: number; list: { total: number; rows: LineItem[] } };
const HOW = ['These patients have something late by a day or more, or nobody is looking after them.', 'Open the patient. You see what is late, which desk has it, and since when.', 'Ask that desk, or take it over yourself. The patient leaves this list when it is done.'];

/** The safety net: every patient the hospital has not followed up, by the desk that has them. */
export default async function SlippingPage({ searchParams }: { searchParams: { desk?: string; stop?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('line.view')) notFound();
  const desk = searchParams.desk ?? null; const stop = searchParams.stop ?? null;
  const { data, error } = await createClient().schema('crm').rpc('slipping', { p_centre: role?.centre_id ?? getFilters().centre ?? null, p_stop: stop, p_desk: desk });
  const d = data as Data | null;
  const chip = (href: string, on: boolean, label: string, n: number, red = false) => (
    <Link href={href} aria-current={on ? 'true' : undefined} className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-base ${on ? 'border-teal-700 bg-teal-700 font-semibold text-white' : red ? 'border-red-300 text-red-800' : 'border-slate-300 text-slate-800 hover:border-teal-700'}`}><span>{label}</span><span className="font-bold">{n}</span></Link>
  );
  const query = (next: { desk?: string | null; stop?: string | null }) => {
    const q = new URLSearchParams(); const dk = next.desk === undefined ? desk : next.desk; const st = next.stop === undefined ? stop : next.stop;
    if (dk) q.set('desk', dk); if (st) q.set('stop', st);
    return q.size ? `/slipping?${q}` : '/slipping';
  };

  return (
    <div>
      <PageHead title="Not followed up" sub={d ? <>{d.people} {d.people === 1 ? 'patient' : 'patients'}</> : null} how={{ id: 'slipping', steps: HOW }} />
      {error || !d ? <Failed /> : (
        <>
          {d.desks.length > 0 ? (
            <div className="mt-4 space-y-3">
              <div><p className="text-base font-medium">Who has them</p><ul className="mt-1.5 flex flex-wrap gap-2"><li>{chip(query({ desk: null }), !desk, 'Everyone', d.people)}</li>{d.desks.map((x) => <li key={x.code}>{chip(query({ desk: x.code }), desk === x.code, x.name, x.n, x.code === 'nobody')}</li>)}</ul></div>
              <div><p className="text-base font-medium">Where they are</p><ul className="mt-1.5 flex flex-wrap gap-2"><li>{chip(query({ stop: null }), !stop, 'Every stop', d.people)}</li>{d.stops.filter((x) => x.n > 0).map((x) => <li key={x.code}>{chip(query({ stop: x.code }), stop === x.code, x.name, x.n)}</li>)}</ul></div>
            </div>
          ) : null}
          {d.list.rows.length === 0 ? <Empty title="Nobody here">{d.people === 0 ? 'Every patient is being followed up. Well done.' : 'No patient matches both. Pick Everyone or Every stop.'}</Empty> : <LineRows rows={d.list.rows} />}
        </>
      )}
    </div>
  );
}
