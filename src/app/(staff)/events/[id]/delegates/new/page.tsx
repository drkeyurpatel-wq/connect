import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { Panel, PanelHead } from '@/components/hq/ui';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { DelegateForm } from '../../../EventForms';

/** Somebody is registered by hand: at the desk on the day, or from a phone call. */
export default async function DelegateNewPage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff(); if (!permissions.has('programme.manage')) notFound();
  const crm = createClient().schema('crm');
  const [{ data: ev }, { data: cats }] = await Promise.all([
    crm.from('programme').select('id, name').eq('id', params.id).is('deleted_at', null).maybeSingle(),
    crm.from('programme_category').select('id, name').eq('programme_id', params.id).eq('active', true).is('deleted_at', null).order('display_order'),
  ]);
  if (!ev) notFound();
  return (
    <>
      <SubHead back={(ev as { name: string }).name} backTo={`/events/${params.id}`} title="Add a delegate" note="At the desk on the day, or from a phone call." />
      <DelegateForm eventId={params.id} categories={((cats ?? []) as { id: string; name: string }[]).map((c) => ({ value: c.id, label: c.name }))}>
        <Panel><PanelHead title="What happens next" /><ul className="space-y-1.5 p-3 text-grid text-slate-700"><li>The badge can be printed at once, and the delegate can be checked in.</li><li>Somebody who is a patient of Health1 or came to an earlier event keeps the same Health1 ID.</li><li>Nobody is registered twice for one event.</li></ul></Panel>
      </DelegateForm>
    </>
  );
}
