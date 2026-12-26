import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { btn, Panel } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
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
  if (!permissions.has(list.permission)) notFound();

  const initial: Record<string, string> = {}; let mayChange = true; let everywhere = false; let elsewhere = false;
  for (const f of list.fields) {
    initial[f.name] = f.name === 'active' ? 'true' : f.name === 'display_order' ? '0' : f.name === 'warn_percent' ? '75'
      : f.name === 'preferred_language' ? 'en' : f.name === 'kind' && f.options ? f.options[0].value
      : f.name === 'subject_type' ? 'person' : f.initial ?? '';
  }
  if (!isNew) {
    const { data } = await createClient().schema('crm').from(list.table).select('*').eq('id', params.id).is('deleted_at', null).maybeSingle();
    if (!data) notFound();
    // A manager of one hospital reads an entry for all hospitals but does not change it.
    const at = list.table === 'centre' ? params.id : 'centre_id' in data ? (data as { centre_id: string | null }).centre_id : undefined;
    if (at !== undefined) { everywhere = at === null; mayChange = await mayAt(list.permission, at); }
    // The account of somebody who also works at another hospital, or for all of them, is not changed by the manager of one.
    if (list.table === 'staff' && mayChange) { const { data: may } = await createClient().schema('crm').rpc('staff_may_change', { p_staff: params.id }); elsewhere = may === false; mayChange = !elsewhere; }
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
  if (isNew && !list.fields.some((f) => f.name === 'centre_id') && !(await mayAt(list.permission, null))) return <><SubHead back={list.title} backTo={`/settings/${list.key}`} title={list.title} /><Panel className="mt-3 px-4 py-10 text-center"><p className="text-head font-semibold">This list counts for all hospitals</p><p className="mt-1 text-grid text-slate-600">The app admin or the CMD adds to it.</p></Panel></>;
  const options = await loadOptions(list);
  const first = list.fields.find((f) => f.name === list.columns[0]);
  const name = !first ? '' : first.type === 'lookup' ? options[first.name]?.find((o) => o.value === initial[first.name])?.label ?? '' : first.type === 'select' ? first.options?.find((o) => o.value === initial[first.name])?.label ?? '' : initial[first.name];

  return (
    <div className="max-w-4xl">
      <SubHead back={list.title} backTo={`/settings/${list.key}`} title={isNew ? 'Add an entry' : name || list.title} />
      {mayChange ? null : <p role="note" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-grid text-amber-950">{elsewhere ? 'This person also works at another hospital, or for all of them. The app admin or the CMD changes the account and makes the PIN link.' : everywhere ? 'This entry counts for all hospitals. You can read it here; the app admin or the CMD changes it.' : 'This entry belongs to another hospital. You can read it here.'}{everywhere && !list.noAdd && list.fields.some((f) => f.name === 'centre_id') ? ' To do it differently in your hospital, add an entry for your hospital.' : ''}</p>}
      <RowForm listKey={list.key} id={isNew ? null : params.id} fields={list.fields} options={options} initial={initial} locked={!mayChange} />
      {list.key === 'staff' && !isNew && mayChange ? <PinLinkForm staffId={params.id} /> : null}
      {list.key === 'staff' && !isNew && permissions.has('audit.view') ? <p className="mt-3"><Link href={`/settings/audit?staff=${params.id}&days=7`} className={btn('plain')}>What this person opened and changed</Link></p> : null}
    </div>
  );
}
