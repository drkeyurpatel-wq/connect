import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A launch-step task from My work opens its launch. */
export default async function LaunchStepPage({ params }: { params: { id: string } }) {
  await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').from('launch_step').select('launch_id').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  redirect(`/launches/${(data as { launch_id: string }).launch_id}`);
}
