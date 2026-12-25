import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { tabByKey } from '@/lib/events';
import { StaffShell } from '@/components/staff/StaffShell';
import { RowForm } from '../../../../EventForms';

/** Add or change one row inside an event: a session, a faculty member, a track, a category, an invite code, a sponsor or an amount. */
export default async function EventRowPage({ params }: { params: { id: string; tab: string; row: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const tab = tabByKey(params.tab);
  if (!tab?.fields || !permissions.has('programme.manage')) notFound();
  const crm = createClient().schema('crm');
  const { data: ev } = await crm.from('programme').select('id, name').eq('id', params.id).is('deleted_at', null).maybeSingle();
  if (!ev) notFound();
  const isNew = params.row === 'new';
  const initial: Record<string, string> = {};
  if (!isNew) {
    const { data } = await crm.from(tab.table).select(tab.fields.map((f) => f.name).join(', ')).eq('id', params.row).eq('programme_id', params.id).maybeSingle();
    if (!data) notFound();
    for (const f of tab.fields) {
      const v = (data as unknown as Record<string, unknown>)[f.name];
      initial[f.name] = v === null || v === undefined ? '' : f.type === 'rupees' ? String(Number(v) / 100) : f.type === 'time' ? String(v).slice(0, 5) : f.type === 'date' ? String(v).slice(0, 10) : String(v);
    }
  }
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/events/${params.id}?tab=${tab.key}`} className="text-sm font-medium text-brand">‹ {(ev as { name: string }).name} · {tab.label}</Link>
      <h1 className="mt-2 page-title">{isNew ? tab.addLabel ?? 'Add' : 'Change'}</h1>
      <RowForm eventId={params.id} tab={tab.key} rowId={isNew ? '' : params.row} fields={tab.fields} initial={initial} />
    </StaffShell>
  );
}
