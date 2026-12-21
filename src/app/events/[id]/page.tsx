import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatRupees } from '@/lib/format';
import { EVENT_TABS, EVENT_TYPE, REG_STATUS, tabByKey, type Row } from '@/lib/events';
import { StaffShell } from '@/components/staff/StaffShell';

type Ev = { id: string; centre_id: string; name: string; programme_type: string; tagline: string | null; venue_name: string | null; venue_city: string | null; start_date: string | null; end_date: string | null; centre_name: string; registrations: number; registered: number; pending: number; attended: number; registration_open: boolean; capacity: number | null; budget_paise: number | null; organiser_name: string | null };
type Delegate = { id: string; full_name: string; health1_id: string; status: string; organisation: string | null; city: string | null; speciality_text: string | null; category_name: string | null; checkins: number; needs_review: boolean; registered_at: string | null };

const PAGE = 50;

/** One event with everything inside it: delegates, attendance, check-ins, the programme, faculty, messages, prints, feedback, sponsors and money. */
export default async function EventPage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string; q?: string; status?: string; page?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('programme_summary').select('id, centre_id, name, programme_type, tagline, venue_name, venue_city, start_date, end_date, centre_name, registrations, registered, pending, attended, registration_open, capacity, budget_paise, organiser_name').eq('id', params.id).maybeSingle();
  const ev = data as Ev | null;
  if (!ev) notFound();
  const canManage = permissions.has('programme.manage');
  const { data: lp } = permissions.has('marketing.manage')
    ? await crm.from('landing_page').select('id').eq('programme_id', ev.id).is('deleted_at', null).order('created_at').limit(1).maybeSingle()
    : { data: null };
  const regPage = (lp as { id: string } | null)?.id ?? null;
  const tabKey = searchParams.tab ?? 'delegates';
  const tab = tabByKey(tabKey);
  const q = (searchParams.q ?? '').trim().slice(0, 60);
  const page = Math.max(1, Number(searchParams.page) || 1);
  const from = (page - 1) * PAGE;
  const status = searchParams.status && REG_STATUS[searchParams.status] ? searchParams.status : '';

  let delegates: Delegate[] = []; let rows: Row[] = []; let total = 0;
  if (tabKey === 'delegates') {
    let dq = crm.from('programme_registration_live').select('id, full_name, health1_id, status, organisation, city, speciality_text, category_name, checkins, needs_review, registered_at', { count: 'exact' })
      .eq('programme_id', ev.id).order('registered_at', { ascending: false }).range(from, from + PAGE - 1);
    if (status) dq = dq.eq('status', status);
    if (q) dq = dq.ilike('full_name', `%${q.replace(/[%_,()]/g, ' ')}%`);
    const res = await dq;
    delegates = (res.data ?? []) as Delegate[]; total = res.count ?? 0;
    if (delegates.length > 0) await crm.rpc('log_read', { p_table: 'programme_registration', p_row_id: null, p_person_id: null, p_centre_id: ev.centre_id });
  } else if (tab) {
    let tq = crm.from(tab.table).select(tab.select, { count: 'exact' }).eq('programme_id', ev.id).is('deleted_at', null).range(from, from + PAGE - 1);
    for (const o of tab.order) tq = tq.order(o.column, { ascending: o.ascending, nullsFirst: false });
    if (q && tab.search) tq = tq.ilike(tab.search, `%${q.replace(/[%_,()]/g, ' ')}%`);
    const res = await tq;
    rows = (res.data ?? []) as unknown as Row[]; total = res.count ?? 0;
    if (rows.length > 0) await crm.rpc('log_read', { p_table: tab.table, p_row_id: null, p_person_id: null, p_centre_id: ev.centre_id });
  } else if (tabKey !== 'delegates') notFound();

  const href = (over: Record<string, string | number>) => {
    const sp = new URLSearchParams({ tab: tabKey, ...(q ? { q } : {}), ...(status ? { status } : {}), ...Object.fromEntries(Object.entries(over).map(([k, v]) => [k, String(v)])) });
    return `/events/${ev.id}?${sp.toString()}`;
  };
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const searchable = tabKey === 'delegates' || Boolean(tab?.search);

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/events" className="text-sm font-medium text-brand">‹ Events</Link>
      <section className="mt-2 rounded-xl border border-slate-200 bg-white p-4">
        <h1 className="break-words text-xl font-semibold">{ev.name}</h1>
        {ev.tagline ? <p className="break-words text-sm text-slate-700">{ev.tagline}</p> : null}
        <p className="mt-1 text-sm text-slate-700">{EVENT_TYPE[ev.programme_type] ?? ev.programme_type} · {ev.start_date ? formatDateIST(ev.start_date) : 'date not set'}{ev.end_date && ev.end_date !== ev.start_date ? ` to ${formatDateIST(ev.end_date)}` : ''}</p>
        <p className="break-words text-sm text-slate-700">{[ev.venue_name, ev.venue_city].filter(Boolean).join(', ') || ev.centre_name}{ev.organiser_name ? ` · ${ev.organiser_name}` : ''}</p>
        <div className="mt-3 grid grid-cols-4 gap-2 text-sm">
          {[['Delegates', ev.registrations], ['Registered', ev.registered], ['Waiting', ev.pending], ['Came', ev.attended]].map(([label, n]) => (
            <div key={String(label)}><span className="block text-xl font-semibold">{n}</span><span className="text-slate-600">{label}</span></div>
          ))}
        </div>
        <p className="mt-2 text-sm text-slate-700">Registration is {ev.registration_open ? 'open' : 'closed'}{ev.capacity ? ` · ${ev.capacity} places` : ''}{ev.budget_paise ? ` · budget ${formatRupees(Number(ev.budget_paise))}` : ''}</p>
        {canManage ? <Link href={`/events/${ev.id}/edit`} className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Change event details</Link> : null}
        {permissions.has('marketing.manage') ? <Link href={regPage ? `/marketing/pages/${regPage}` : `/marketing/pages/new?event=${ev.id}`} className="ml-2 mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{regPage ? 'Registration page' : 'Make a registration page'}</Link> : null}
      </section>

      {canManage ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href={`/events/${ev.id}/scan`} className="flex h-11 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-brand-fg">Scan badges</Link>
          <Link href={`/events/${ev.id}/badges`} className="flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Print badges</Link>
          <Link href={`/events/${ev.id}/certificates`} className="flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Certificates</Link>
          <Link href={`/events/${ev.id}/wall`} className="flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Wall screen</Link>
          {permissions.has('export.bulk') ? <a href={`/events/${ev.id}/export`} className="flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Download the delegate list</a> : null}
        </div>
      ) : null}

      <nav aria-label="Inside this event" className="mt-4 flex flex-wrap gap-2">
        {[{ key: 'delegates', label: 'Delegates' }, ...EVENT_TABS].map((t) => (
          <Link key={t.key} href={`/events/${ev.id}?tab=${t.key}`} aria-current={t.key === tabKey ? 'page' : undefined}
            className={`flex h-11 items-center rounded-lg border px-3 text-sm font-medium ${t.key === tabKey ? 'border-brand bg-teal-50 text-brand' : 'border-slate-300 bg-white'}`}>{t.label}</Link>
        ))}
      </nav>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        {searchable ? (
          <form className="flex min-w-0 flex-1 flex-wrap items-end gap-2">
            <input type="hidden" name="tab" value={tabKey} />
            <label className="block min-w-0 flex-1"><span className="mb-1 block text-sm font-medium">Find by name</span><input name="q" defaultValue={q} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base" /></label>
            {tabKey === 'delegates' ? (
              <label className="block"><span className="mb-1 block text-sm font-medium">Status</span>
                <select name="status" defaultValue={status} className="h-11 rounded-lg border border-slate-300 bg-white px-2 text-base"><option value="">All</option>{Object.entries(REG_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              </label>
            ) : null}
            <button type="submit" className="h-11 rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold">Show</button>
          </form>
        ) : null}
        {canManage && tabKey === 'delegates' ? <Link href={`/events/${ev.id}/delegates/new`} className="flex h-11 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-brand-fg">Add delegate</Link> : null}
        {canManage && tab?.fields ? <Link href={`/events/${ev.id}/row/${tab.key}/new`} className="flex h-11 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-brand-fg">{tab.addLabel ?? 'Add'}</Link> : null}
      </div>

      <p className="mt-3 text-sm text-slate-700">{total} {total === 1 ? 'row' : 'rows'}{pages > 1 ? ` · page ${page} of ${pages}` : ''}</p>

      {tabKey === 'delegates' ? (
        delegates.length === 0 ? <p className="mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{q || status ? 'No delegate matches.' : 'No delegates yet. Add the first one.'}</p> : (
          <ul className="mt-2 space-y-2">
            {delegates.map((d) => (
              <li key={d.id}>
                <Link href={`/events/${ev.id}/delegates/${d.id}`} className="block rounded-xl border border-slate-200 bg-white p-4">
                  <span className="block break-words text-base font-medium">{d.full_name}</span>
                  <span className="block break-words text-sm text-slate-700">{[d.speciality_text, d.organisation, d.city].filter(Boolean).join(' · ') || d.health1_id}</span>
                  <span className={`block text-sm ${d.status === 'registered' ? 'text-slate-700' : 'font-medium text-amber-900'}`}>{REG_STATUS[d.status] ?? d.status}{d.category_name ? ` · ${d.category_name}` : ''}{d.checkins > 0 ? ` · came ${d.checkins} ${d.checkins === 1 ? 'day' : 'days'}` : ''}{d.needs_review ? ' · details need a look' : ''}</span>
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : tab ? (
        rows.length === 0 ? <p className="mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{q ? 'Nothing matches.' : tab.empty}</p> : (
          <ul className="mt-2 space-y-2">
            {rows.map((r) => {
              const body = (
                <>
                  <span className="block break-words text-base font-medium">{tab.title(r)}</span>
                  {tab.lines(r).filter(Boolean).map((line, i) => <span key={i} className="block break-words text-sm text-slate-700">{line}</span>)}
                </>
              );
              return (
                <li key={String(r.id)}>
                  {canManage && tab.fields ? <Link href={`/events/${ev.id}/row/${tab.key}/${String(r.id)}`} className="block rounded-xl border border-slate-200 bg-white p-4">{body}<span className="mt-1 block text-sm font-medium text-brand">Change</span></Link>
                    : <div className="rounded-xl border border-slate-200 bg-white p-4">{body}</div>}
                </li>
              );
            })}
          </ul>
        )
      ) : null}

      {pages > 1 ? (
        <div className="mt-4 flex items-center gap-2">
          {page > 1 ? <Link href={href({ page: page - 1 })} className="flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">‹ Earlier page</Link> : null}
          {page < pages ? <Link href={href({ page: page + 1 })} className="flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Next page ›</Link> : null}
        </div>
      ) : null}
    </StaffShell>
  );
}
