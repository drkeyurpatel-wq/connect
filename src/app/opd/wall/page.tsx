import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { initials } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { AutoRefresh } from '@/components/shared/AutoRefresh';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The waiting-room screen: tokens and initials only, never full names. One column per doctor. */
export default async function OpdWallPage({ searchParams }: { searchParams: { centre?: string } }) {
  const { permissions } = await requireStaff();
  const centre = searchParams.centre && uuid.test(searchParams.centre) ? searchParams.centre : null;
  type Row = { id: string; full_name: string; consultant_id: string; consultant_name: string; token_no: number; status: string; centre_name: string };
  let rows: Row[] = [];
  if (permissions.has('opd.view') && centre) {
    const { data } = await createClient().schema('crm').from('opd_visit_live')
      .select('id, full_name, consultant_id, consultant_name, token_no, status, centre_name')
      .eq('centre_id', centre).eq('visit_date', todayIST()).in('status', ['waiting', 'vitals_done', 'in_consult']).order('token_no').limit(500);
    rows = (data ?? []) as Row[];
  }
  const doctors = Array.from(new Map(rows.map((r) => [r.consultant_id, r.consultant_name])).entries());

  return (
    <main className="min-h-screen bg-slate-900 p-6 text-white">
      <AutoRefresh seconds={5} />
      <h1 className="text-3xl font-semibold">Health1 OPD{rows[0] ? ` · ${rows[0].centre_name.replace(/^Health1\s+/, '')}` : ''}</h1>
      {!centre || !permissions.has('opd.view') ? <p className="mt-6 text-xl">Open this screen from OPD today.</p>
        : rows.length === 0 ? <p className="mt-6 text-2xl text-slate-300">No one is waiting.</p> : (
        <div className="mt-6 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {doctors.map(([id, name]) => {
            const mine = rows.filter((r) => r.consultant_id === id);
            const inside = mine.filter((r) => r.status === 'in_consult');
            return (
              <section key={id} className="rounded-2xl bg-slate-800 p-5">
                <h2 className="text-2xl font-semibold">{name}</h2>
                <p className="mt-3 text-lg text-slate-300">With the doctor now</p>
                <p className="text-5xl font-bold text-emerald-300">{inside.length ? inside.map((r) => r.token_no).join(', ') : '—'}</p>
                <p className="mt-4 text-lg text-slate-300">Waiting</p>
                <ul className="mt-1 flex flex-wrap gap-2">
                  {mine.filter((r) => r.status !== 'in_consult').map((r) => (
                    <li key={r.id} className="rounded-lg bg-slate-700 px-3 py-2 text-2xl font-semibold">{r.token_no} <span className="text-lg font-normal text-slate-300">{initials(r.full_name)}</span></li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
}
