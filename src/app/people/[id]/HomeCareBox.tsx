import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { formatDateIST } from '@/lib/format';
import { HC_REQ_STATUS, serviceText } from '@/lib/homecare';

/** Patient 360: home care arranged, with a button to arrange more. */
export async function HomeCareBox({ personId, canAdd }: { personId: string; canAdd: boolean }) {
  const { data } = await createClient().schema('crm').from('home_care_live').select('id, services, start_on, status, visits_done, visits_planned').eq('person_id', personId).order('created_at', { ascending: false }).limit(4);
  const rows = (data ?? []) as { id: string; services: string[]; start_on: string; status: string; visits_done: number; visits_planned: number }[];
  if (rows.length === 0 && !canAdd) return null;
  return (
    <section className="card p-4">
      <h2 className="text-base font-semibold">Home care</h2>
      {rows.length === 0 ? <p className="mt-1 text-sm text-slate-600">None arranged.</p> : (
        <ul className="mt-2 space-y-1 text-sm">{rows.map((r) => <li key={r.id}><Link href={`/home-care/${r.id}`} className="font-medium text-brand">{formatDateIST(`${r.start_on}T12:00:00+05:30`)}</Link> · {serviceText(r.services)} · {r.visits_done} of {r.visits_planned} visits · {HC_REQ_STATUS[r.status]?.label}</li>)}</ul>
      )}
      {canAdd ? <Link href={`/home-care/new?person=${personId}`} className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Arrange home care</Link> : null}
    </section>
  );
}
