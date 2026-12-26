import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { Scanner } from './Scanner';

/** Check-in at the gate by scanning badges with the phone's camera. */
export default async function ScanPage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff(); if (!permissions.has('programme.manage')) notFound();
  const { data } = await createClient().schema('crm').from('programme_summary').select('id, name').eq('id', params.id).maybeSingle();
  const ev = data as { id: string; name: string } | null; if (!ev) notFound();
  return (
    <>
      <SubHead back={ev.name} backTo={`/events/${ev.id}`} title="Scan badges" note="Entry, food and kit. Each is counted once a day for every delegate." />
      <Scanner eventId={ev.id} />
    </>
  );
}
