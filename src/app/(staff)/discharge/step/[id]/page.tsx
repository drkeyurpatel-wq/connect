import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';

/** Opens the discharge a step belongs to. Used by task links on My work. */
export default async function DischargeStepLink({ params }: { params: { id: string } }) {
  await requireStaff();
  const { data } = await createClient().schema('crm').from('discharge_step').select('discharge_case_id').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  redirect(`/discharge/${(data as { discharge_case_id: string }).discharge_case_id}`);
}
