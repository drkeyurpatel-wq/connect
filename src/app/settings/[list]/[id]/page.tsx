import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getList } from '@/lib/admin/lists';
import { loadOptions } from '@/lib/admin/data';
import { StaffShell } from '@/components/staff/StaffShell';
import { PinLinkForm, RowForm } from './RowForm';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function RowPage({ params }: { params: { list: string; id: string } }) {
  const list = getList(params.list);
  if (!list) notFound();
  const isNew = params.id === 'new';
  if (!isNew && !uuid.test(params.id)) notFound();
  const { profile, role, permissions } = await requireStaff();
  const allowed = permissions.has(list.permission);

  const initial: Record<string, string> = {};
  for (const f of list.fields) {
    initial[f.name] = f.name === 'active' ? 'true' : f.name === 'display_order' ? '0' : f.name === 'warn_percent' ? '75'
      : f.name === 'preferred_language' ? 'en' : f.name === 'kind' && f.options ? f.options[0].value
      : f.name === 'subject_type' ? 'person' : f.initial ?? '';
  }
  if (!isNew && allowed) {
    const { data } = await createClient().schema('crm').from(list.table).select('*').eq('id', params.id).is('deleted_at', null).maybeSingle();
    if (!data) notFound();
    for (const f of list.fields) {
      const value = (data as Record<string, unknown>)[f.name];
      initial[f.name] = value === null || value === undefined ? ''
        : f.type === 'time' ? String(value).slice(0, 5)
        : f.type === 'rupees' ? String(Number(value) / 100)
        : f.type === 'days' ? (Array.isArray(value) ? (value as number[]).join(', ') : String(value))
        // Stored in UTC, typed in India time.
        : f.type === 'datetime' ? new Date(new Date(String(value)).getTime() + 5.5 * 3600_000).toISOString().slice(0, 16)
        : String(value);
    }
  }
  const options = allowed ? await loadOptions(list) : {};

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/settings/${list.key}`} className="text-sm font-medium text-brand">‹ {list.title}</Link>
      <h1 className="mt-2 page-title">{isNew ? `Add to ${list.title}` : `Change ${list.title}`}</h1>
      {allowed ? (
        <>
          <RowForm listKey={list.key} id={isNew ? null : params.id} fields={list.fields} options={options} initial={initial} />
          {list.key === 'staff' && !isNew ? <PinLinkForm staffId={params.id} /> : null}
        </>
      ) : (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot change this list.</p>
      )}
    </StaffShell>
  );
}
