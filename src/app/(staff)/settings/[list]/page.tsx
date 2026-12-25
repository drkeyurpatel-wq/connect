import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Back } from '@/components/line/HeadSlip';
import { ListFilter } from '@/components/line/ListFilter';
import { PageHead } from '@/components/line/PageHead';
import { Empty, Failed, Go } from '@/components/line/Slip';
import { loadOptions, mayAt, type Options } from '@/lib/admin/data';
import { getList, isShortCode, type Field, type ListDef } from '@/lib/admin/lists';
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

/** Rows on one page of a list. A longer list is searched and paged by the database, so every row can be reached. */
const PAGE = 200;

/** The search over the shown columns, in the words of the database's web address: text columns by their letters, columns that point to another list by the names found there. */
function searchOf(list: ListDef, options: Options, q: string): string {
  const like = `"*${q.replace(/["\\]/g, (c) => `\\${c}`)}*"`; const low = q.toLowerCase();
  return list.columns.flatMap((name) => {
    const f = list.fields.find((x) => x.name === name); if (!f) return [];
    if (f.type === 'text' || f.type === 'longtext') return [`${name}.ilike.${like}`];
    if (f.type === 'lookup') { const ids = (options[name] ?? []).filter((o) => o.label?.toLowerCase().includes(low)).slice(0, 60).map((o) => o.value); return ids.length > 0 ? [`${name}.in.(${ids.join(',')})`] : []; }
    return [];
  }).join(',');
}

export default async function ListPage({ params, searchParams }: { params: { list: string }; searchParams: { saved?: string; q?: string; page?: string; only?: string } }) {
  const list = getList(params.list);
  if (!list) notFound();
  const { permissions } = await requireStaff();
  if (!permissions.has(list.permission)) return <><Back href="/settings">Settings</Back><PageHead title={list.title} /><Empty title="Your role cannot change this list">Ask the app admin if something here must change.</Empty></>;

  const q = (searchParams.q ?? '').trim().slice(0, 60); const page = Math.max(0, Math.floor(Number(searchParams.page) || 0)); const canTick = list.fields.some((f) => f.name === 'reviewed'); const open = canTick && searchParams.only === 'unchecked';
  // A list without a hospital of its own counts everywhere: a manager of one hospital reads it.
  const [mayAdd, options] = await Promise.all([list.fields.some((f) => f.name === 'centre_id') ? true : mayAt(list.permission, null), loadOptions(list)]);
  const search = q ? searchOf(list, options, q) : '';
  let ask = createClient().schema('crm').from(list.table).select('*', { count: 'exact' }).is('deleted_at', null).order(list.orderBy).order('id').range(page * PAGE, page * PAGE + PAGE - 1);
  if (search) ask = ask.or(search);
  if (open) ask = ask.eq('reviewed', false);
  const { data, error, count } = q && !search ? { data: [], error: null, count: 0 } : await ask; const total = count ?? 0; const long = total > PAGE || Boolean(q) || open || page > 0;
  const to = (x: { page?: number; only?: boolean }) => { const u = new URLSearchParams(); if (q) u.set('q', q); if (x.only ?? open) u.set('only', 'unchecked'); if (x.page) u.set('page', String(x.page)); const t = u.toString(); return `/settings/${list.key}${t ? `?${t}` : ''}`; };
  const rows = (data ?? []) as Record<string, unknown>[];
  const [title, ...rest] = list.columns.map((name) => list.fields.find((f) => f.name === name)!).filter((f) => f && !isShortCode(f) && f.name !== 'active');
  const hasActive = list.fields.some((f) => f.name === 'active');

  return (
    <div className="max-w-4xl">
      <PageHead back={<Back href="/settings">Settings</Back>} title={list.title} sub={list.intro} action={list.noAdd || !mayAdd ? null : <Go href={`/settings/${list.key}/new`}>Add</Go>} />
      {mayAdd ? null : <p role="note" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-base text-amber-950">This list counts for all hospitals. You can read it here; the app admin or the CMD changes it.</p>}
      {searchParams.saved ? <p role="status" className="mt-4 rounded-lg bg-teal-50 px-3 py-2.5 text-base text-teal-900">Saved.</p> : null}
      {long ? (
        <form action={`/settings/${list.key}`} className="mt-4 flex flex-wrap items-center gap-2" role="search">
          <input type="search" name="q" defaultValue={q} placeholder="Find on this list" aria-label="Find on this list" className="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base sm:max-w-sm" />
          {open ? <input type="hidden" hidden name="only" value="unchecked" /> : null}
          <button type="submit" className="min-h-12 rounded-lg border border-slate-400 bg-white px-5 text-base font-semibold hover:border-teal-700">Find</button>
          {canTick ? <Link href={to({ only: !open })} aria-pressed={open} role="button" className={`inline-flex min-h-12 items-center rounded-lg border px-3.5 text-base ${open ? 'border-teal-700 bg-teal-700 font-semibold text-white' : 'border-slate-300 bg-white hover:border-teal-700'}`}>Not checked yet</Link> : null}
          <p className="text-base text-slate-600"><span data-keep-words>{total.toLocaleString('en-IN')}</span> <span>found</span></p>
        </form>
      ) : null}
      {error ? <Failed /> : rows.length === 0 ? (q || open || page > 0 ? <Empty title="Nothing fits this search."><Link href={`/settings/${list.key}`} className="font-semibold text-teal-800 underline underline-offset-4">Show the whole list</Link></Empty> : <Empty title="Nothing on this list yet">{list.noAdd || !mayAdd ? null : 'Tap Add to make the first one.'}</Empty>) : (
        <>
          {!long && rows.length > 8 ? <ListFilter list="settings-rows" label="Find on this list" /> : null}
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
          {total > PAGE ? (
            <nav aria-label="Pages" className="mt-4 flex items-center gap-3 text-base">
              <span className="text-slate-600" data-keep-words>{(page * PAGE + 1).toLocaleString('en-IN')}–{Math.min((page + 1) * PAGE, total).toLocaleString('en-IN')} / {total.toLocaleString('en-IN')}</span>
              {page > 0 ? <Go kind="plain" href={to({ page: page - 1 })}>Back</Go> : null}{(page + 1) * PAGE < total ? <Go kind="plain" href={to({ page: page + 1 })}>Next</Go> : null}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
