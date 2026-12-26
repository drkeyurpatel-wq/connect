import { notFound, redirect } from 'next/navigation';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

/** Opens the stay a step of going home belongs to. Used by the links on My work. */
export default async function DischargeStepLink({ params }: { params: { id: string } }) {
  await requireStaff();
  const { data } = await createClient().schema('crm').from('discharge_step').select('discharge_case:discharge_case_id(admission_id)').eq('id', params.id).maybeSingle();
  const stay = (data as unknown as { discharge_case: { admission_id: string } | null } | null)?.discharge_case;
  if (!stay) notFound();
  redirect(`/inpatients/${stay.admission_id}?part=home`);
}
