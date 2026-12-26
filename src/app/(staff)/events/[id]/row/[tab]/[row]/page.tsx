import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { cx, Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { tabByKey, type Row } from '@/lib/events';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { RowForm } from '../../../../EventForms';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const BESIDE = 40;

/** Add or change one row inside an event: a session, a faculty member, a track, a category, an invite code, a sponsor or an amount. */
export default async function EventRowPage({ params }: { params: { id: string; tab: string; row: string } }) {
  const { permissions } = await requireStaff(); if (!permissions.has('programme.manage')) notFound();
  const tab = tabByKey(params.tab); const isNew = params.row === 'new'; if (!tab?.fields || !ID.test(params.id) || !(isNew || ID.test(params.row))) notFound();
  const crm = createClient().schema('crm'); let list = crm.from(tab.table).select(tab.select, { count: 'exact' }).eq('programme_id', params.id).is('deleted_at', null).limit(BESIDE);
  for (const o of tab.order) list = list.order(o.column, { ascending: o.ascending, nullsFirst: false });
  const [{ data: ev }, { data: beside, count }, one] = await Promise.all([crm.from('programme').select('id, name').eq('id', params.id).is('deleted_at', null).maybeSingle(), list,
    isNew ? null : crm.from(tab.table).select(tab.fields.map((f) => f.name).join(', ')).eq('id', params.row).eq('programme_id', params.id).is('deleted_at', null).maybeSingle()]);
  if (!ev || (one && !one.data)) notFound();
  const initial: Record<string, string> = {};
  if (one?.data) for (const f of tab.fields) {
    const v = (one.data as unknown as Record<string, unknown>)[f.name];
    initial[f.name] = v === null || v === undefined ? '' : f.type === 'rupees' ? String(Number(v) / 100) : f.type === 'time' ? String(v).slice(0, 5) : f.type === 'date' ? String(v).slice(0, 10) : String(v);
  }
  const rows = (beside ?? []) as unknown as (Row & { id: string })[]; const title = isNew ? tab.addLabel ?? 'Add' : 'Change';
  return (
    <>
      <SubHead back={(ev as { name: string }).name} backTo={`/events/${params.id}?tab=${tab.key}`} title={title} note={tab.label} />
      <RowForm key={params.row} eventId={params.id} tab={tab.key} title={tab.label} rowId={isNew ? '' : params.row} fields={tab.fields} initial={initial}>
        <Panel><PanelHead title="There already" note={count ? <span data-keep-words>{count}</span> : undefined} />
          {rows.length === 0 ? <p className="p-3 text-grid text-slate-600">{tab.empty}</p> : <ul className="max-h-[32rem] divide-y divide-line overflow-y-auto">{rows.map((r) => <li key={r.id}><Link href={`/events/${params.id}/row/${tab.key}/${r.id}`} aria-current={r.id === params.row ? 'page' : undefined} className={cx('block px-3 py-2 text-grid hover:bg-slate-50', r.id === params.row && 'bg-teal-50')}><span className="block font-semibold" data-keep-words>{tab.title(r)}</span>{tab.lines(r)[0] ? <span className="block text-xs text-slate-600" data-keep-words>{tab.lines(r)[0]}</span> : null}</Link></li>)}</ul>}
          {(count ?? 0) > rows.length ? <p className="border-t border-line px-3 py-2 text-xs text-slate-600">The first {BESIDE} are shown.</p> : null}</Panel>
      </RowForm>
    </>
  );
}
