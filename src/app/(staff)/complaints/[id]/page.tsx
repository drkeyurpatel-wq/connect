import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';

/** Opens the stay a complaint belongs to. Used by task links on My work. */
export default async function ComplaintLink({ params }: { params: { id: string } }) {
  await requireStaff();
  const { data } = await createClient().schema('crm').from('complaint').select('admission_id').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  redirect(`/inpatients/${(data as { admission_id: string }).admission_id}?tab=needs#complaints`);
}
