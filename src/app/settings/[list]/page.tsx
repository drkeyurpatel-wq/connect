import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getList, type Field } from '@/lib/admin/lists';
import { loadOptions, type Options } from '@/lib/admin/data';
import { formatDateIST, formatDateTimeIST, formatRupees, maskMobile } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';

function show(field: Field, value: unknown, options: Options): string {
  if (value === null || value === undefined || value === '') return field.emptyLabel ?? '—';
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
  const { profile, role, permissions } = await requireStaff();
  const allowed = permissions.has(list.permission);

  const [options, rowsResult] = allowed
    ? await Promise.all([
        loadOptions(list),
        createClient().schema('crm').from(list.table).select('*').is('deleted_at', null).order(list.orderBy).limit(500),
      ])
    : [{} as Options, { data: [], error: null }];
  const rows = (rowsResult.data ?? []) as Record<string, unknown>[];
  const columns = list.columns.map((name) => list.fields.find((f) => f.name === name)!).filter(Boolean);
  const [title, ...rest] = columns;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/settings" className="text-sm font-medium text-brand">‹ Settings</Link>
      <div className="mt-2 flex items-center gap-3">
        <h1 className="page-title">{list.title}</h1>
        {allowed ? (
          <Link href={`/settings/${list.key}/new`} className="ml-auto flex h-12 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Add</Link>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-slate-600">{list.intro}</p>
      {searchParams.saved ? <p className="mt-3 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">Saved.</p> : null}

      {!allowed ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot change this list.</p>
      ) : rowsResult.error ? (
        <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">The list could not be loaded. Refresh the page.</p>
      ) : rows.length === 0 ? (
        <p className="mt-5 card p-6 text-base text-slate-700">Nothing here yet. Use Add to make the first one.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {rows.map((r) => (
            <li key={String(r.id)}>
              <Link href={`/settings/${list.key}/${String(r.id)}`} className="block card p-4 hover:border-brand">
                <div className="break-words text-base font-medium">{show(title, r[title.name], options)}</div>
                <div className="mt-1 text-sm text-slate-600">
                  {rest.map((f) => `${f.label}: ${show(f, r[f.name], options)}`).join(' · ')}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </StaffShell>
  );
}
