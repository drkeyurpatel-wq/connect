import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Find, Pager } from '@/components/hq/List';
import { SubHead, Table, type TCol } from '@/components/hq/Table';
import { btn, Chip, cx, Panel } from '@/components/hq/ui';
import { ListFilter } from '@/components/line/ListFilter';
import { Failed } from '@/components/line/Slip';
import { loadOptions, mayAt, type Options } from '@/lib/admin/data';
import { getList, isShortCode, type Field, type ListDef } from '@/lib/admin/lists';
import { formatDateIST, formatDateTimeIST, formatRupees, maskMobile } from '@/lib/format';
import { pageOf, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Row = Record<string, unknown> & { id: string };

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

/** One settings list as a table: what it is for, a search, and every entry in one line. */
export default async function ListPage({ params, searchParams }: { params: { list: string }; searchParams: { saved?: string; q?: string; page?: string; only?: string } }) {
  const list = getList(params.list); if (!list) notFound(); const path = `/settings/${list.key}`;
  const { permissions } = await requireStaff();
  if (!permissions.has(list.permission)) return <><SubHead back="Settings" backTo="/settings" title={list.title} /><Panel className="mt-3 px-4 py-10 text-center"><p className="text-head font-semibold">Your role cannot change this list</p><p className="mt-1 text-grid text-slate-600">Ask the app admin if something here must change.</p></Panel></>;
  const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const canTick = list.fields.some((f) => f.name === 'reviewed'); const open = canTick && searchParams.only === 'unchecked';
  // A list without a hospital of its own counts everywhere: a manager of one hospital reads it.
  const [mayAdd, options] = await Promise.all([list.fields.some((f) => f.name === 'centre_id') ? true : mayAt(list.permission, null), loadOptions(list)]);
  const search = q ? searchOf(list, options, q) : '';
  let ask = createClient().schema('crm').from(list.table).select('*', { count: 'exact' }).is('deleted_at', null).order(list.orderBy).order('id').range(page * PAGE, page * PAGE + PAGE - 1);
  if (search) ask = ask.or(search);
  if (open) ask = ask.eq('reviewed', false);
  const { data, error, count } = q && !search ? { data: [], error: null, count: 0 } : await ask; const total = count ?? 0; const long = total > PAGE || Boolean(q) || open || page > 0;
  const to = (x: { page?: number; only?: boolean }) => { const u = new URLSearchParams(); if (q) u.set('q', q); if (x.only ?? open) u.set('only', 'unchecked'); if (x.page && x.page > 1) u.set('page', String(x.page)); const t = u.toString(); return `${path}${t ? `?${t}` : ''}`; };
  const fields = list.columns.map((name) => list.fields.find((f) => f.name === name)!).filter((f) => f && !isShortCode(f) && f.name !== 'active');
  const cols: TCol<Row>[] = fields.map((f, i) => ({
    key: f.name, label: f.label, right: i > 0 && (f.type === 'number' || f.type === 'rupees'), main: i === 0,
    cell: (r) => { const v = show(f, r[f.name], options); if (i === 0) return <b className="font-semibold" data-keep-words>{v || 'No name'}</b>; if (!v) return null; return f.type === 'boolean' ? <span className={r[f.name] ? 'font-medium' : 'text-slate-500'}>{v}</span> : <span className={cx((f.type === 'longtext' || f.type === 'text') && 'line-clamp-2 max-w-[34rem]')} data-keep-words>{v}</span>; },
  }));
  if (list.fields.some((f) => f.name === 'active')) cols.push({ key: 'active', label: 'In use', w: 96, cell: (r) => (r.active === false ? <Chip tone="bad">Not in use</Chip> : <span className="text-slate-500">Yes</span>) });
  const rows = (data ?? []) as Row[];

  return (
    <div className={fields.length > 4 ? 'max-w-7xl' : 'max-w-5xl'}>
      <SubHead back="Settings" backTo="/settings" title={list.title}>{list.noAdd || !mayAdd ? null : <Link href={`${path}/new`} className={btn('main')}>Add</Link>}</SubHead>
      <p className="mt-1 max-w-3xl text-grid text-slate-600">{list.intro}</p>
      {mayAdd ? null : <p role="note" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-grid text-amber-950">This list counts for all hospitals. You can read it here; the app admin or the CMD changes it.</p>}
      {searchParams.saved ? <p role="status" className="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-grid font-medium text-emerald-900">Saved.</p> : null}
      {error ? <Failed /> : <>
        {long ? <div className="mt-3 flex flex-wrap items-center gap-2"><Find path={path} q={q} label="Find on this list" keep={{ only: open ? 'unchecked' : null }} />
          {canTick ? <Link href={to({ only: !open })} aria-pressed={open} role="button" className={cx(btn(open ? 'main' : 'plain'), 'h-11 md:h-8')}>Not checked yet</Link> : null}
          <p className="text-grid text-slate-600"><span data-keep-words>{total.toLocaleString('en-IN')}</span> <span>found</span></p></div>
          : rows.length > 8 ? <ListFilter list="settings-rows" label="Find on this list" /> : null}
        <Table id="settings-rows" tight cols={cols} rows={rows} href={(r) => `${path}/${r.id}`} none={q || open || page > 0 ? 'Nothing fits this search.' : 'Nothing on this list yet.'} />
        <Pager page={page} size={PAGE} total={total} to={(n) => to({ page: n })} /></>}
    </div>
  );
}
