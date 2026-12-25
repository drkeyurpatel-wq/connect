import { notFound } from 'next/navigation';
import { Back } from '@/components/line/HeadSlip';
import { PageHead } from '@/components/line/PageHead';
import { Empty } from '@/components/line/Slip';
import { loadOptions } from '@/lib/admin/data';
import { getList } from '@/lib/admin/lists';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { PinLinkForm, RowForm } from './RowForm';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function RowPage({ params }: { params: { list: string; id: string } }) {
  const list = getList(params.list);
  if (!list) notFound();
  const isNew = params.id === 'new';
  if (isNew ? list.noAdd : !uuid.test(params.id)) notFound();
  const { permissions } = await requireStaff();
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
  if (!allowed) return <><Back href="/settings">Settings</Back><PageHead title={list.title} /><Empty title="Your role cannot change this list">Ask the app admin if something here must change.</Empty></>;
  const options = await loadOptions(list);
  const first = list.fields.find((f) => f.name === list.columns[0]);
  const name = !first ? '' : first.type === 'lookup' ? options[first.name]?.find((o) => o.value === initial[first.name])?.label ?? '' : first.type === 'select' ? first.options?.find((o) => o.value === initial[first.name])?.label ?? '' : initial[first.name];

  return (
    <div className="max-w-2xl">
      <PageHead back={<Back href={`/settings/${list.key}`}>{list.title}</Back>} title={isNew ? 'Add' : <span data-keep-words>{name || list.title}</span>} sub={isNew ? list.title : null} />
      <RowForm listKey={list.key} id={isNew ? null : params.id} fields={list.fields} options={options} initial={initial} />
      {list.key === 'staff' && !isNew ? <PinLinkForm staffId={params.id} /> : null}
    </div>
  );
}
