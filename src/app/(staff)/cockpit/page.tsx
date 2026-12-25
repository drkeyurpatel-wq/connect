import Link from '@/components/shared/Link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST } from '@/lib/format';
import { readDay, todayIST } from '@/lib/appointments';
import { minutes, openLink, percent, type CentreRow } from '@/lib/cockpit';
import { StaffShell } from '@/components/staff/StaffShell';
import { Block, DayRange, Num } from './Parts';
import { ChartsBlock } from '@/components/charts/ChartsBlock';
import { RangePicker } from '@/components/charts/RangePicker';
import { readRange } from '@/lib/chart';

/** The cockpit: one card per centre with the funnel, beds, discharge and what needs attention. Every count opens the list behind it. */
export default async function CockpitPage({ searchParams }: { searchParams: { from?: string; to?: string; range?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  if (!permissions.has('cockpit.view')) {
    // A consultant's own numbers: the grid gives a doctor only their own row.
    const { data: mine } = await crm.rpc('consultant_grid', { p_from: todayIST(), p_to: todayIST(), p_centre: null, p_speciality: null, p_consultant: null });
    const me = ((mine ?? []) as { consultant_id: string }[])[0];
    if (me) redirect(`/cockpit/consultants/${me.consultant_id}`);
  }
  const today = todayIST();
  const to = searchParams.to ? readDay(searchParams.to) : today;
  const from = searchParams.from ? readDay(searchParams.from) : `${to.slice(0, 8)}01`;
  const { data } = permissions.has('cockpit.view') ? await crm.rpc('centre_cockpit', { p_from: from, p_to: to, p_centre: null }) : { data: [] };
  const rows = (data ?? []) as CentreRow[];
  const days = `from=${from}&to=${to}`;
  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title">Cockpit</h1>
         {permissions.has('cockpit.view') ? <Link href="/huddle" className="ml-auto flex h-12 items-center rounded-lg border border-slate-400 bg-white px-5 text-base font-semibold">Daily huddle</Link> : null}
        {permissions.has('cockpit.view') ? <Link href="/cockpit/digest" className="flex h-12 items-center rounded-lg border border-slate-400 bg-white px-5 text-base font-semibold">Morning list</Link> : null}
        {permissions.has('cockpit.view') ? <Link href={`/reports?${days}`} className="flex h-12 items-center rounded-lg border border-slate-400 bg-white px-5 text-base font-semibold">Reports</Link> : null}
        {permissions.has('cockpit.view') ? <Link href={`/cockpit/consultants?${days}`} className="flex h-12 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">All consultants</Link> : null}
      </div>
      {!permissions.has('cockpit.view') ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include the cockpit.</p>
      ) : (
        <>
          <section className="mt-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-base font-semibold">Trends across your centres</h2><RangePicker days={readRange(searchParams.range)} base={`/cockpit?${days}`} /></div>
            <ChartsBlock keys={['leads', 'opd', 'admitted']} title="Enquiries, OPD and admissions" days={readRange(searchParams.range)} extras={['funnel', 'payer', 'source', 'speciality']} />
          </section>
          <h2 className="mt-8 text-base font-semibold">Each centre, for the days chosen</h2>
          <DayRange from={from} to={to} today={today} />
          <p className="mt-3 text-sm">{formatDateIST(`${from}T12:00:00+05:30`)} to {formatDateIST(`${to}T12:00:00+05:30`)}. Tap any teal number to see the patients behind it. Practice records are left out.</p>
          {rows.length === 0 ? <p className="mt-4 card p-4 text-sm text-slate-600">No centre to show.</p> : (
            <ul className="mt-4 space-y-3">
              {rows.map((c) => {
                const go = (path: string) => openLink(path, { centre: c.centre_id });
                const red = c.late_tasks + c.open_complaints + c.low_reviews_waiting;
                return (
                  <li key={c.centre_id} className="card p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold">{c.centre_name}</h2>
                      {red > 0 ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-900">{red} need attention</span> : null}
                      <Link href={openLink('/cockpit/consultants', { centre: c.centre_id })} className="ml-auto text-sm font-medium text-brand underline">Consultants</Link>
                    </div>
                    <Block title="Funnel, for the days chosen">
                      <Num n={c.leads} label="Leads" href={permissions.has('marketing.view') ? `${go('/marketing')}` : undefined} />
                      <Num n={percent(c.leads_contacted, c.leads)} label="Spoken to" />
                      <Num n={c.appointments} label="Appointments" href={go('/appointments')} />
                      <Num n={c.opd_visits} label="OPD visits" href={go('/opd')} />
                      <Num n={c.advised} label="Admission advised" href={go('/cases')} />
                      <Num n={c.admitted} label="Admitted" href={go('/inpatients')} />
                    </Block>
                    <Block title="Beds and stay, now">
                      <Num n={`${c.beds_occupied} of ${c.beds}`} label="Beds in use" href={go('/beds')} />
                      <Num n={percent(c.beds_occupied, c.beds)} label="Occupancy" />
                      <Num n={c.inpatients} label="In-patients" href={go('/inpatients')} />
                      <Num n={c.long_stay} label="Staying longer than expected" href={go('/inpatients')} warn={c.long_stay > 0} />
                    </Block>
                    <Block title="Discharge">
                      <Num n={c.discharges_due_today} label="Expected to go today" href={go('/inpatients')} />
                      <Num n={c.discharges_in_progress} label="Being discharged now" href={go('/discharge')} />
                      <Num n={c.discharges} label="Discharges, days chosen" href={go('/discharge')} />
                      <Num n={minutes(c.discharge_median_minutes)} label="Usual time to leave" />
                    </Block>
                    <Block title="Needs attention">
                      <Num n={c.late_tasks} label="Late tasks" href={go('/cockpit/late')} warn={c.late_tasks > 0} />
                      <Num n={c.escalated_tasks} label="Sent up the chain" href={go('/cockpit/late')} warn={c.escalated_tasks > 0} />
                      <Num n={c.open_complaints} label="Complaints open" href={go('/complaints')} warn={c.open_complaints > 0} />
                      <Num n={c.low_reviews_waiting} label="Low reviews, no reply" href={go('/marketing/reviews')} warn={c.low_reviews_waiting > 0} />
                      <Num n={c.feedback_score === null ? '—' : `${Number(c.feedback_score).toFixed(1)} of 10`} label={`Feedback (${c.feedback_count})`} href={c.feedback_count > 0 ? go('/surveys') : undefined} />
                    </Block>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
