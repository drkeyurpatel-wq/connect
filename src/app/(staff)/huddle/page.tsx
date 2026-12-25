import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST, formatTimeIST, formatDuration } from '@/lib/format';
import { addDays, todayIST } from '@/lib/appointments';
import { minutes, openLink, type CentreRow } from '@/lib/cockpit';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { BrandMark } from '@/components/shared/BrandMark';
import { ActionForm } from './ActionForm';

export const dynamic = 'force-dynamic';

type LateRow = { owner_role_name: string | null };
type Action = { id: string; title: string; status: string; due_at: string | null; colour: string; seconds_left: number | null; owner_staff_id: string | null; completed_at: string | null };

const day = (d: string) => formatDateIST(`${d}T12:00:00+05:30`);

/** One figure with yesterday's change against the day before. Up is not always good, so the change is shown, not judged. */
function Figure({ n, before, label, href, big, warn }: { n: number | string; before?: number; label: string; href?: string; big: boolean; warn?: boolean }) {
  const num = typeof n === 'number' ? n : null;
  const diff = num !== null && before !== undefined ? num - before : null;
  const body = (
    <>
      <span className={`block font-semibold leading-none ${big ? 'text-5xl' : 'text-3xl'} ${warn ? 'text-red-700' : href ? 'text-brand' : 'text-slate-900'}`}>{n}</span>
      <span className={`mt-1.5 block leading-snug text-slate-700 ${big ? 'text-lg' : 'text-sm'}`}>{label}</span>
      {diff !== null ? <span className={`block text-slate-500 ${big ? 'text-base' : 'text-xs'}`}>{diff === 0 ? 'same as the day before' : `${diff > 0 ? '+' : '−'}${Math.abs(diff)} on the day before`}</span> : null}
    </>
  );
  return href ? <Link href={href} className="-mx-2 rounded-lg px-2 py-2 hover:bg-teal-50">{body}</Link> : <div className="py-2">{body}</div>;
}

function Block({ title, children, tone, big }: { title: string; children: React.ReactNode; tone?: 'red'; big: boolean }) {
  return (
    <section className={`card p-4 ${tone === 'red' ? 'ring-red-200' : ''}`}>
      <h2 className={`font-semibold ${big ? 'text-2xl' : 'text-lg'} ${tone === 'red' ? 'text-red-800' : ''}`}>{title}</h2>
      <div className={`mt-2 grid gap-x-4 ${big ? 'grid-cols-3 lg:grid-cols-6' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'}`}>{children}</div>
    </section>
  );
}

/**
 * The daily huddle: one page for the 9 am meeting at a centre. Yesterday against the day before, the position now, what needs a
 * decision, and the actions agreed, which become tasks for their owners. No patient names appear, so the wall view is safe on a TV.
 */
export default async function HuddlePage({ searchParams }: { searchParams: { wall?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const filters = getFilters();
  const centre = filters.centre ?? role?.centre_id ?? null;
  const wall = searchParams.wall === '1';
  const can = permissions.has('cockpit.view');
  const today = todayIST(); const yesterday = addDays(today, -1); const before = addDays(today, -2);

  let ready = false; let centreName = '';
  let y: CentreRow | null = null; let b: CentreRow | null = null; let now: CentreRow | null = null;
  let admitsToday = 0; let otToday = 0; let opdToday = 0; let escalations = 0;
  let lateByDesk: [string, number][] = [];
  let actions: Action[] = [];
  let people: { staff_id: string; full_name: string; role_names: string }[] = [];
  const ownerName = new Map<string, string>();

  if (can && centre) {
    const crm = createClient().schema('crm');
    const [cy, cb, cn, cases, ot, appts, late, esc, acts, ppl] = await Promise.all([
      crm.rpc('centre_cockpit', { p_from: yesterday, p_to: yesterday, p_centre: centre }),
      crm.rpc('centre_cockpit', { p_from: before, p_to: before, p_centre: centre }),
      crm.rpc('centre_cockpit', { p_from: today, p_to: today, p_centre: centre }),
      crm.from('admission_case_live').select('id', { count: 'exact', head: true }).eq('centre_id', centre).is('closed_at', null).eq('is_training', false).eq('planned_admission_on', today),
      crm.from('ot_board_live').select('id', { count: 'exact', head: true }).eq('centre_id', centre).eq('slot_date', today).neq('status', 'cancelled').eq('is_training', false),
      crm.from('appointment_live').select('id', { count: 'exact', head: true }).eq('centre_id', centre).neq('status', 'cancelled').eq('is_training', false)
        .gte('slot_start', `${today}T00:00:00+05:30`).lte('slot_start', `${today}T23:59:59+05:30`),
      crm.from('task_live').select('owner_role_name').eq('centre_id', centre).eq('status', 'open').eq('colour', 'red').limit(2000),
      crm.from('escalation').select('id', { count: 'exact', head: true }).eq('centre_id', centre).is('closed_at', null),
      crm.from('task_live').select('id, title, status, due_at, colour, seconds_left, owner_staff_id, completed_at').eq('centre_id', centre).eq('task_type_code', 'HUDDLE_ACTION')
        .gte('created_at', `${addDays(today, -7)}T00:00:00+05:30`).order('created_at', { ascending: false }).limit(100),
      crm.rpc('huddle_people', { p_centre: centre }),
    ]);
    y = ((cy.data ?? []) as CentreRow[])[0] ?? null; b = ((cb.data ?? []) as CentreRow[])[0] ?? null; now = ((cn.data ?? []) as CentreRow[])[0] ?? null;
    centreName = now?.centre_name ?? y?.centre_name ?? '';
    admitsToday = cases.count ?? 0; otToday = ot.count ?? 0; opdToday = appts.count ?? 0; escalations = esc.count ?? 0;
    const counts = new Map<string, number>();
    for (const r of (late.data ?? []) as LateRow[]) counts.set(r.owner_role_name ?? 'Nobody named', (counts.get(r.owner_role_name ?? 'Nobody named') ?? 0) + 1);
    lateByDesk = Array.from(counts.entries()).sort((a, c) => c[1] - a[1]);
    // Open actions from the last week, and those finished today.
    actions = ((acts.data ?? []) as Action[]).filter((a) => a.status === 'open' || (a.completed_at && a.completed_at >= `${today}T00:00:00+05:30`));
    people = (ppl.data ?? []) as typeof people;
    for (const p of people) ownerName.set(p.staff_id, p.full_name);
    ready = Boolean(now);
  }

  const go = (path: string) => (centre ? openLink(path, { centre }) : path);
  const lateTotal = lateByDesk.reduce((a, [, n]) => a + n, 0);
  const red = lateTotal + escalations + (now?.open_complaints ?? 0) + (now?.long_stay ?? 0) + (now?.low_reviews_waiting ?? 0);

  const body = !can ? (
    <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">The huddle screen is for unit heads and the group team. Your role does not include it.</p>
  ) : !centre ? (
    <div className="mt-4 space-y-3">
      <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Pick the centre whose huddle this is.</p>
      <FilterBar fields={['centre']} path="/huddle" />
    </div>
  ) : !ready ? (
    <p className="mt-5 card p-4 text-sm text-slate-700">The numbers for this centre could not be loaded. Refresh the page.</p>
  ) : (
    <div className="mt-4 space-y-4">
      <Block title={`Yesterday, ${day(yesterday)}`} big={wall}>
        <Figure big={wall} n={y?.leads ?? 0} before={b?.leads} label="New leads" href={wall ? undefined : '/leads'} />
        <Figure big={wall} n={y?.opd_visits ?? 0} before={b?.opd_visits} label="Seen in OPD" />
        <Figure big={wall} n={y?.advised ?? 0} before={b?.advised} label="Advised admission" />
        <Figure big={wall} n={y?.admitted ?? 0} before={b?.admitted} label="Admitted" />
        <Figure big={wall} n={y?.discharges ?? 0} before={b?.discharges} label="Went home" />
        <Figure big={wall} n={minutes(y?.discharge_median_minutes ?? null)} label="Usual time from fit to leaving" />
      </Block>

      <Block title="Today, now" big={wall}>
        <Figure big={wall} n={now && now.beds > 0 ? `${now.beds - now.beds_occupied}` : '0'} label={now && now.beds > 0 ? `Beds free of ${now.beds}` : 'Beds free (none set up)'} href={wall ? undefined : go('/beds')} />
        <Figure big={wall} n={now?.inpatients ?? 0} label="In-patients" href={wall ? undefined : go('/inpatients')} />
        <Figure big={wall} n={admitsToday} label="Admissions booked today" href={wall ? undefined : '/admissions'} />
        <Figure big={wall} n={now?.discharges_due_today ?? 0} label="Expected to go home" href={wall ? undefined : go('/discharge')} />
        <Figure big={wall} n={otToday} label="Theatre cases" href={wall ? undefined : go('/ot')} />
        <Figure big={wall} n={opdToday} label="OPD appointments" href={wall ? undefined : go('/appointments')} />
      </Block>

      <section className={`card p-4 ${red > 0 ? 'ring-red-200' : ''}`}>
        <h2 className={`font-semibold ${wall ? 'text-2xl' : 'text-lg'} ${red > 0 ? 'text-red-800' : ''}`}>Needs a decision</h2>
        {red === 0 ? <p className={`mt-1 text-slate-700 ${wall ? 'text-lg' : 'text-sm'}`}>Nothing is late or waiting on a decision.</p> : (
          <div className={`mt-2 grid gap-x-4 ${wall ? 'grid-cols-3 lg:grid-cols-5' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'}`}>
            <Figure big={wall} n={lateTotal} warn={lateTotal > 0} label="Late tasks" href={wall ? undefined : go('/cockpit/late')} />
            <Figure big={wall} n={escalations} warn={escalations > 0} label="Sent up the chain, still open" href={wall ? undefined : go('/cockpit/late')} />
            <Figure big={wall} n={now?.open_complaints ?? 0} warn={(now?.open_complaints ?? 0) > 0} label="Complaints open" href={wall ? undefined : go('/complaints')} />
            <Figure big={wall} n={now?.long_stay ?? 0} warn={(now?.long_stay ?? 0) > 0} label="Staying longer than expected" href={wall ? undefined : go('/inpatients')} />
            <Figure big={wall} n={now?.low_reviews_waiting ?? 0} warn={(now?.low_reviews_waiting ?? 0) > 0} label="Low reviews without a reply" href={wall ? undefined : go('/marketing/reviews')} />
          </div>
        )}
        {lateByDesk.length > 0 ? (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <h3 className={`font-semibold text-slate-700 ${wall ? 'text-lg' : 'text-sm'}`}>Late tasks by desk</h3>
            <ul className={`mt-1 flex flex-wrap gap-2 ${wall ? 'text-lg' : 'text-sm'}`}>
              {lateByDesk.map(([desk, n]) => <li key={desk} className="rounded-full bg-red-50 px-3 py-1 text-red-900">{desk}: {n}</li>)}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="card p-4">
        <h2 className={`font-semibold ${wall ? 'text-2xl' : 'text-lg'}`}>Actions</h2>
        {!wall ? <div className="mt-3"><ActionForm centre={centre} people={people} /></div> : null}
        {actions.length === 0 ? <p className={`mt-3 text-slate-600 ${wall ? 'text-lg' : 'text-sm'}`}>No action is open. Add one above when the meeting agrees on something.</p> : (
          <ul className="mt-3 divide-y divide-slate-100">
            {actions.map((a) => {
              const done = a.status === 'done';
              const tone = done ? 'border-l-emerald-500' : a.colour === 'red' ? 'border-l-red-600' : a.colour === 'amber' ? 'border-l-amber-500' : 'border-l-slate-300';
              return (
                <li key={a.id} className={`border-l-[5px] py-2 pl-3 ${tone}`}>
                  <span className={`block font-medium ${wall ? 'text-xl' : 'text-base'} ${done ? 'text-slate-500 line-through' : ''}`}>{a.title}</span>
                  <span className={`block text-slate-600 ${wall ? 'text-base' : 'text-sm'}`}>
                    {a.owner_staff_id ? ownerName.get(a.owner_staff_id) ?? 'Someone' : 'Nobody named'}
                    {' · '}{done ? 'done' : a.due_at ? `by ${formatDateIST(a.due_at) === formatDateIST(new Date()) ? formatTimeIST(a.due_at) : formatDateIST(a.due_at)}${a.seconds_left !== null && a.seconds_left < 0 ? `, ${formatDuration(-a.seconds_left)} late` : ''}` : ''}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );

  if (wall) {
    return (
      <main className="min-h-screen p-6">
        <AutoRefresh seconds={60} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <BrandMark size="lg" />
          <h1 className="text-2xl font-semibold"><span>Daily huddle</span>, <span data-keep-words>{centreName}, {day(today)}</span></h1>
          <Link href="/huddle" className="text-base font-medium text-brand underline">Leave wall view</Link>
        </div>
        {body}
      </main>
    );
  }
  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="page-title">Daily huddle</h1>
          <p className="text-sm text-slate-700">{centreName ? `${centreName} · ` : ''}{day(today)}. Practice records are left out.</p>
        </div>
        {can && centre ? <Link href="/huddle?wall=1" className="ml-auto flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Show on the meeting-room TV</Link> : null}
      </div>
      {can && centre && !role?.centre_id ? <div className="mt-3"><FilterBar fields={['centre']} path="/huddle" /></div> : null}
      {body}
    </StaffShell>
  );
}
