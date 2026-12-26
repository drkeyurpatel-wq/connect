import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';

/** Opens the feedback a service recovery case belongs to. Used by task links on My work. */
export default async function RecoveryLink({ params }: { params: { id: string } }) {
  await requireStaff();
  const { data } = await createClient().schema('crm').from('service_recovery').select('survey_response_id').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  redirect(`/surveys/${(data as { survey_response_id: string }).survey_response_id}`);
}
