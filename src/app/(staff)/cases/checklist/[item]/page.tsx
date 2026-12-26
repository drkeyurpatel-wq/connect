import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Opens the checklist of the case that a checklist task belongs to. Used by the links on My work. */
export default async function ChecklistItemLink({ params }: { params: { item: string } }) {
  await requireStaff();
  if (!uuid.test(params.item)) notFound();
  const { data } = await createClient().schema('crm').from('checklist_item_live').select('admission_case_id').eq('id', params.item).maybeSingle();
  if (!data) notFound();
  redirect(`/cases/${(data as { admission_case_id: string }).admission_case_id}/checklist#${params.item}`);
}
