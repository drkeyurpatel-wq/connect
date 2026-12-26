import { notFound, redirect } from 'next/navigation';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A request to an insurer is worked on where the patient is: on the page of the stay once they are in a bed, before that on the page of the operation. */
export default async function CashlessRequestPage({ params }: { params: { id: string } }) {
  await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('insurance_request').select('admission_id, admission_case_id').eq('id', params.id).is('deleted_at', null).maybeSingle();
  const q = data as { admission_id: string | null; admission_case_id: string | null } | null;
  if (!q) notFound();
  // A request made before the patient came in belongs to the stay now.
  const stay = q.admission_id ?? (q.admission_case_id ? ((await crm.from('admission').select('id').eq('admission_case_id', q.admission_case_id).neq('status', 'cancelled').is('deleted_at', null).order('arrived_at', { ascending: false }).limit(1).maybeSingle()).data as { id: string } | null)?.id : null);
  redirect(stay ? `/inpatients/${stay}?part=insurance` : `/cases/${q.admission_case_id}?part=insurance`);
}
