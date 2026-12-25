import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Back } from '@/components/line/HeadSlip';
import { ListFilter } from '@/components/line/ListFilter';
import { PageHead } from '@/components/line/PageHead';
import { Empty, Failed, Go } from '@/components/line/Slip';
import { loadOptions, mayAt, type Options } from '@/lib/admin/data';
import { getList, isShortCode, type Field } from '@/lib/admin/lists';
import { formatDateIST, formatDateTimeIST, formatRupees, maskMobile } from '@/lib/format';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

function show(field: Field, value: unknown, options: Options): string {
  if (value === null || value === undefined || value === '') return field.emptyLabel ?? '';
  if (field.type === 'boolean') return value ? 'Yes' : 'No';
  if (field.type === 'mobile') return maskMobile(String(value));
  if (field.type === 'time') return String(value).slice(0, 5);
  if (field.type === 'rupees') return formatRupees(Number(value));
  if (field.type === 'days') return Array.isArray(value) ? `Day ${(value as number[]).join(', ')}` : String(value);
  if (field.type === 'datetime') return formatDateTimeIST(String(value));
  if (field.type === 'date') return formatDateIST(String(value));
  if (field.type === 'select') return field.options?.find((o) => o.value === String(value))?.label ?? String(value);
  if (field.type === 'lookup') return options[field.name]?.find((o) => o.value === value)?.label ?? 'Not found';
  return String(value);
}

export default async function ListPage({ params, searchParams }: { params: { list: string }; searchParams: { saved?: string } }) {
  const list = getList(params.list);
  if (!list) notFound();
  const { permissions } = await requireStaff();
  if (!permissions.has(list.permission)) return <><Back href="/settings">Settings</Back><PageHead title={list.title} /><Empty title="Your role cannot change this list">Ask the app admin if something here must change.</Empty></>;

  // A list without a hospital of its own counts everywhere: a manager of one hospital reads it.
  const [mayAdd, options, { data, error }] = await Promise.all([list.fields.some((f) => f.name === 'centre_id') ? true : mayAt(list.permission, null), loadOptions(list), createClient().schema('crm').from(list.table).select('*').is('deleted_at', null).order(list.orderBy).limit(500)]);
  const rows = (data ?? []) as Record<string, unknown>[];
  const [title, ...rest] = list.columns.map((name) => list.fields.find((f) => f.name === name)!).filter((f) => f && !isShortCode(f) && f.name !== 'active');
  const hasActive = list.fields.some((f) => f.name === 'active');

  return (
    <div className="max-w-4xl">
      <PageHead back={<Back href="/settings">Settings</Back>} title={list.title} sub={list.intro} action={list.noAdd || !mayAdd ? null : <Go href={`/settings/${list.key}/new`}>Add</Go>} />
      {mayAdd ? null : <p role="note" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-base text-amber-950">This list counts for all hospitals. You can read it here; the app admin or the CMD changes it.</p>}
      {searchParams.saved ? <p role="status" className="mt-4 rounded-lg bg-teal-50 px-3 py-2.5 text-base text-teal-900">Saved.</p> : null}
      {error ? <Failed /> : rows.length === 0 ? <Empty title="Nothing on this list yet">{list.noAdd || !mayAdd ? null : 'Tap Add to make the first one.'}</Empty> : (
        <>
          {rows.length > 8 ? <ListFilter list="settings-rows" label="Find on this list" /> : null}
          <ul id="settings-rows" className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
            {rows.map((r) => (
              <li key={String(r.id)}>
                <Link href={`/settings/${list.key}/${String(r.id)}`} className="flex min-h-14 flex-wrap items-baseline gap-x-6 gap-y-0.5 px-1 py-3 hover:bg-teal-50">
                  <span className="min-w-0 basis-64 break-words text-lg font-semibold" data-keep-words>{show(title, r[title.name], options) || 'No name'}</span>
                  <span className="flex min-w-0 flex-1 flex-wrap gap-x-5 text-base">{rest.map((f) => { const v = show(f, r[f.name], options); return v ? <span key={f.name}><span className="text-slate-600">{f.label}</span> <span data-keep-words>{v}</span></span> : null; })}
                    {hasActive && r.active === false ? <span className="font-semibold text-red-700">Not in use</span> : null}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
