import { notFound, redirect } from 'next/navigation';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A booked operation is worked on where the patient is: on the page of the stay once they are in a bed, before that on the page of the operation. */
export default async function OtCasePage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff();
  if (!permissions.has('ot.view') || !uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').from('ot_booking').select('admission_id, admission_case_id').eq('id', params.id).is('deleted_at', null).maybeSingle();
  const b = data as { admission_id: string | null; admission_case_id: string | null } | null;
  if (b?.admission_id) redirect(`/inpatients/${b.admission_id}?part=op`);
  if (b?.admission_case_id) redirect(`/cases/${b.admission_case_id}?part=theatre`);
  notFound();
}
