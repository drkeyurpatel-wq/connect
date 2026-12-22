import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { initials } from '@/lib/format';
import { BED_STATUS, BED_STATUS_ORDER } from '@/lib/beds';
import { AutoRefresh } from '@/components/shared/AutoRefresh';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TONE: Record<string, string> = {
  ready: 'bg-emerald-700', reserved: 'bg-sky-700', occupied: 'bg-slate-700', cleaning: 'bg-amber-600', blocked: 'bg-red-800', maintenance: 'bg-red-800',
};

/** The bed board for a wall screen: bed numbers and initials only, never full names. */
export default async function BedWallPage({ searchParams }: { searchParams: { centre?: string } }) {
  const { permissions } = await requireStaff();
  const centre = searchParams.centre && uuid.test(searchParams.centre) ? searchParams.centre : null;
  type Row = { id: string; ward_id: string; ward_name: string; code: string; status: string; full_name: string | null; day_of_stay: number | null };
  let rows: Row[] = [];
  if (permissions.has('bed.view') && centre) {
    const { data } = await createClient().schema('crm').from('bed_live').select('id, ward_id, ward_name, code, status, full_name, day_of_stay')
      .eq('centre_id', centre).order('ward_order').order('ward_name').order('display_order').order('code').limit(2000);
    rows = (data ?? []) as Row[];
  }
  const wards = Array.from(new Map(rows.map((r) => [r.ward_id, r.ward_name])).entries());

  return (
    <main className="min-h-screen bg-slate-900 p-6 text-white">
      <AutoRefresh seconds={5} />
      <h1 className="text-3xl font-semibold">Health1 beds</h1>
      {!centre || !permissions.has('bed.view') ? <p className="mt-6 text-xl">Open this screen from Beds.</p>
        : rows.length === 0 ? <p className="mt-6 text-2xl text-slate-300">No beds are set up at this centre.</p> : (
        <>
          <ul className="mt-4 flex flex-wrap gap-3 text-xl">
            {BED_STATUS_ORDER.map((s) => (
              <li key={s} className={`rounded-lg px-4 py-2 ${TONE[s]}`}><span className="font-bold">{rows.filter((r) => r.status === s).length}</span> {BED_STATUS[s].label}</li>
            ))}
          </ul>
          {wards.map(([id, name]) => (
            <section key={id} className="mt-6">
              <h2 className="text-2xl font-semibold">{name}</h2>
              <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
                {rows.filter((r) => r.ward_id === id).map((r) => (
                  <li key={r.id} className={`rounded-lg p-3 ${TONE[r.status]}`}>
                    <span className="block text-2xl font-bold">{r.code}</span>
                    <span className="block text-lg">{r.status === 'occupied' ? `${initials(r.full_name)} · day ${r.day_of_stay ?? 1}` : BED_STATUS[r.status].label}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </main>
  );
}
