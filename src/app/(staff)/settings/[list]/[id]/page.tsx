import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { Panel } from '@/components/hq/ui';
import { loadOptions, mayAt } from '@/lib/admin/data';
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

  const initial: Record<string, string> = {}; let mayChange = true; let everywhere = false;
  for (const f of list.fields) {
    initial[f.name] = f.name === 'active' ? 'true' : f.name === 'display_order' ? '0' : f.name === 'warn_percent' ? '75'
      : f.name === 'preferred_language' ? 'en' : f.name === 'kind' && f.options ? f.options[0].value
      : f.name === 'subject_type' ? 'person' : f.initial ?? '';
  }
  if (!isNew && allowed) {
    const { data } = await createClient().schema('crm').from(list.table).select('*').eq('id', params.id).is('deleted_at', null).maybeSingle();
    if (!data) notFound();
    // A manager of one hospital reads an entry for all hospitals but does not change it.
    const at = list.table === 'centre' ? params.id : 'centre_id' in data ? (data as { centre_id: string | null }).centre_id : undefined;
    if (at !== undefined) { everywhere = at === null; mayChange = await mayAt(list.permission, at); }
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
  const sorry = (back: string, to: string, title: string, text: string) => <><SubHead back={back} backTo={to} title={list.title} /><Panel className="mt-3 px-4 py-10 text-center"><p className="text-head font-semibold">{title}</p><p className="mt-1 text-grid text-slate-600">{text}</p></Panel></>;
  if (!allowed) return sorry('Settings', '/settings', 'Your role cannot change this list', 'Ask the app admin if something here must change.');
  if (isNew && !list.fields.some((f) => f.name === 'centre_id') && !(await mayAt(list.permission, null))) return sorry(list.title, `/settings/${list.key}`, 'This list counts for all hospitals', 'The app admin or the CMD adds to it.');
  const options = await loadOptions(list);
  const first = list.fields.find((f) => f.name === list.columns[0]);
  const name = !first ? '' : first.type === 'lookup' ? options[first.name]?.find((o) => o.value === initial[first.name])?.label ?? '' : first.type === 'select' ? first.options?.find((o) => o.value === initial[first.name])?.label ?? '' : initial[first.name];

  return (
    <div className="max-w-4xl">
      <SubHead back={list.title} backTo={`/settings/${list.key}`} title={isNew ? 'Add an entry' : name || list.title} />
      {mayChange ? null : <p role="note" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-grid text-amber-950">{everywhere ? 'This entry counts for all hospitals. You can read it here; the app admin or the CMD changes it.' : 'This entry belongs to another hospital. You can read it here.'}{everywhere && !list.noAdd && list.fields.some((f) => f.name === 'centre_id') ? ' To do it differently in your hospital, add an entry for your hospital.' : ''}</p>}
      <RowForm listKey={list.key} id={isNew ? null : params.id} fields={list.fields} options={options} initial={initial} locked={!mayChange} />
      {list.key === 'staff' && !isNew ? <PinLinkForm staffId={params.id} /> : null}
    </div>
  );
}
