import { notFound, redirect } from 'next/navigation';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Going home is a part of the page of the stay. This address stays for links that were sent and saved. */
export default async function DischargeCasePage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff();
  if (!permissions.has('bed.view') || !uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').from('discharge_case').select('admission_id').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  redirect(`/inpatients/${(data as { admission_id: string }).admission_id}?part=home`);
}
