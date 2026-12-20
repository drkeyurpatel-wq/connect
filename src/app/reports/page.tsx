import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST, formatRupeesShort } from '@/lib/format';
import { readDay, todayIST } from '@/lib/appointments';
import { minutes, openLink, percent } from '@/lib/cockpit';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { Block, DayRange, Num } from '../cockpit/Parts';

const TABS: Record<string, string> = { opd: 'OPD', conversion: 'OPD to admission', discharge: 'Discharge steps', tasks: 'Work done in time', quality: 'Things to tidy' };
const QUALITY: Record<string, { label: string; to: string }> = {
  leads_unowned: { label: 'Open leads given to nobody', to: '/leads?view=unassigned' },
  leads_no_first_call: { label: 'Leads older than a day with no first call', to: '/leads?view=open' },
  appointments_not_closed: { label: 'Past appointments still marked as booked', to: '/appointments' },
  visits_no_outcome: { label: 'OPD visits from earlier days with no outcome', to: '/opd' },
  cases_no_estimate: { label: 'Admissions advised over a day ago with no estimate', to: '/cases' },
  stays_no_discharge_date: { label: 'In-patients with no expected discharge date', to: '/inpatients' },
};
type Opd = { consultant_id: string; consultant_name: string; centre_id: string; visits: number; new_patients: number; walk_ins: number; no_outcome: number; median_wait_minutes: number | null; appointments: number; no_shows: number };
type Conv = { consultant_id: string; consultant_name: string; centre_id: string; advised: number; converted: number; lost: number; deciding: number; value_advised: number; value_converted: number; value_lost: number; median_days_to_admit: number | null };
type Step = { step_name: string; done: number; median_minutes: number | null; p90_minutes: number | null; late: number };
type Work = { role_name: string; staff_name: string; closed: number; in_time: number; late_closed: number; open_late: number };

/** Reports for the days chosen. Counts open the list behind them, set to that centre and doctor. */
export default async function ReportsPage({ searchParams }: { searchParams: { tab?: string; from?: string; to?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('cockpit.view');
  const filters = getFilters();
  const tab = searchParams.tab && searchParams.tab in TABS ? searchParams.tab : 'opd';
  const today = todayIST();
  const to = searchParams.to ? readDay(searchParams.to) : today;
  const from = searchParams.from ? readDay(searchParams.from) : `${to.slice(0, 8)}01`;
  const crm = createClient().schema('crm');
  const args = { p_from: from, p_to: to, p_centre: filters.centre ?? null };
  const get = async <T,>(fn: string, a: Record<string, unknown> = args): Promise<T[]> => (can ? (((await crm.rpc(fn, a)).data ?? []) as T[]) : []);
  const days = `from=${from}&to=${to}`;
  const card = 'rounded-xl border border-slate-200 bg-white p-4';
  const none = (text: string) => <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{text}</p>;

  let body: React.ReactNode = null;
  if (tab === 'opd') {
    const [rows, mix] = await Promise.all([get<Opd>('report_opd'), get<{ outcome_name: string; visits: number }>('report_opd_outcomes')]);
    const total = mix.reduce((t, m) => t + m.visits, 0);
    body = rows.length === 0 ? none('No OPD visits or appointments in these days.') : (
      <>
        <section className={`mt-4 ${card}`}>
          <h2 className="text-base font-semibold">What the visits ended in ({total})</h2>
          <ul className="mt-2 space-y-1">
            {mix.map((m) => <li key={m.outcome_name} className="flex justify-between gap-3 text-sm"><span>{m.outcome_name}</span><span className="font-semibold">{m.visits} · {percent(m.visits, total)}</span></li>)}
          </ul>
        </section>
        <ul className="mt-3 space-y-3">
          {rows.map((r) => {
            const go = (path: string) => openLink(path, { centre: r.centre_id, consultant: r.consultant_id });
            return (
              <li key={r.consultant_id} className={card}>
                <p className="break-words text-base font-semibold">{r.consultant_name}</p>
                <Block title="OPD">
                  <Num n={r.visits} label="Visits" href={go('/opd')} />
                  <Num n={r.new_patients} label="New patients" />
                  <Num n={r.visits - r.new_patients} label="Came before" />
                  <Num n={r.walk_ins} label="Walk-ins" />
                  <Num n={minutes(r.median_wait_minutes)} label="Usual wait to be called" />
                  <Num n={r.no_outcome} label="No outcome recorded" href={go('/opd')} warn={r.no_outcome > 0} />
                  <Num n={r.appointments} label="Appointments" href={go('/appointments')} />
                  <Num n={r.no_shows} label="Did not come" href={go('/appointments')} warn={r.no_shows > 0} />
                  <Num n={percent(r.no_shows, r.appointments)} label="No-show share" />
                </Block>
              </li>
            );
          })}
        </ul>
      </>
    );
  } else if (tab === 'conversion') {
    const [rows, reasons] = await Promise.all([get<Conv>('report_conversion'), get<{ reason_name: string; cases: number; value_paise: number }>('report_lost_reasons')]);
    body = rows.length === 0 && reasons.length === 0 ? none('No admission was advised in these days.') : (
      <>
        {reasons.length > 0 ? (
          <section className={`mt-4 ${card}`}>
            <h2 className="text-base font-semibold">Why patients were lost</h2>
            <ul className="mt-2 space-y-1">
              {reasons.map((m) => <li key={m.reason_name} className="flex justify-between gap-3 text-sm"><span>{m.reason_name}</span><span className="font-semibold">{m.cases} · {formatRupeesShort(Number(m.value_paise))}</span></li>)}
            </ul>
          </section>
        ) : null}
        <ul className="mt-3 space-y-3">
          {rows.map((r) => {
            const go = openLink('/cases', { centre: r.centre_id, consultant: r.consultant_id });
            return (
              <li key={r.consultant_id} className={card}>
                <p className="break-words text-base font-semibold">{r.consultant_name}</p>
                <Block title="Admissions advised in these days">
                  <Num n={r.advised} label="Advised" href={go} />
                  <Num n={r.converted} label="Admitted" href={go} />
                  <Num n={percent(r.converted, r.advised)} label="Converted" />
                  <Num n={r.deciding} label="Still deciding" href={go} />
                  <Num n={r.lost} label="Lost" href={go} warn={r.lost > 0} />
                  <Num n={r.median_days_to_admit === null ? '—' : `${Number(r.median_days_to_admit)} days`} label="Usual days to admit" />
                  <Num n={formatRupeesShort(Number(r.value_advised))} label="Estimates advised" />
                  <Num n={formatRupeesShort(Number(r.value_converted))} label="Estimates admitted" />
                  <Num n={formatRupeesShort(Number(r.value_lost))} label="Estimates lost" />
                </Block>
              </li>
            );
          })}
        </ul>
      </>
    );
  } else if (tab === 'discharge') {
    const rows = await get<Step>('report_discharge_steps');
    body = rows.length === 0 ? none('No discharge step was finished in these days.') : (
      <ul className="mt-4 space-y-3">
        {rows.map((r) => (
          <li key={r.step_name} className={card}>
            <p className="break-words text-base font-semibold">{r.step_name}</p>
            <Block title="Time taken">
              <Num n={r.done} label="Times done" />
              <Num n={minutes(r.median_minutes)} label="Usual time" />
              <Num n={minutes(r.p90_minutes)} label="Slow cases (9 in 10 are faster)" />
              <Num n={r.late} label="Over the time allowed" warn={r.late > 0} />
              <Num n={percent(r.done - r.late, r.done)} label="Within the time allowed" />
            </Block>
          </li>
        ))}
      </ul>
    );
  } else if (tab === 'tasks') {
    const rows = await get<Work>('report_tasks');
    const desks = Array.from(new Set(rows.map((r) => r.role_name)));
    body = rows.length === 0 ? none('No work was finished in these days and nothing is late.') : (
      <ul className="mt-4 space-y-3">
        {desks.map((desk) => {
          const people = rows.filter((r) => r.role_name === desk);
          const sum = people.reduce((t, r) => ({ closed: t.closed + r.closed, in_time: t.in_time + r.in_time, open_late: t.open_late + r.open_late }), { closed: 0, in_time: 0, open_late: 0 });
          return (
            <li key={desk} className={card}>
              <p className="break-words text-base font-semibold">{desk}</p>
              <Block title="The desk">
                <Num n={sum.closed} label="Finished" />
                <Num n={percent(sum.in_time, sum.closed)} label="Finished in time" />
                <Num n={sum.open_late} label="Late and still open" href="/cockpit/late" warn={sum.open_late > 0} />
              </Block>
              <ul className="mt-3 space-y-1">
                {people.map((r) => <li key={r.staff_name} className="flex justify-between gap-3 text-sm"><span className="break-words">{r.staff_name}</span><span className="shrink-0 font-semibold">{r.closed} finished · {percent(r.in_time, r.closed)} in time{r.open_late > 0 ? ` · ${r.open_late} late` : ''}</span></li>)}
              </ul>
            </li>
          );
        })}
      </ul>
    );
  } else {
    const rows = await get<{ code: string; items: number }>('report_data_quality', { p_centre: filters.centre ?? null });
    const total = rows.reduce((t, r) => t + r.items, 0);
    body = (
      <>
        <p className="mt-4 text-sm">{total === 0 ? 'Nothing needs tidying.' : `${total} ${total === 1 ? 'record needs' : 'records need'} tidying. Tap a line to open the list.`} This list is as of now, not for the days chosen.</p>
        <ul className="mt-3 space-y-2">
          {rows.map((r) => {
            const q = QUALITY[r.code]; if (!q) return null;
            const inner = <><span className={`text-xl font-semibold ${r.items > 0 ? 'text-red-700 underline' : ''}`}>{r.items}</span><span className="ml-3 text-base">{q.label}</span></>;
            return <li key={r.code}>{r.items > 0 ? <Link href={q.to} className={`flex items-center ${card}`}>{inner}</Link> : <div className={`flex items-center ${card}`}>{inner}</div>}</li>;
          })}
        </ul>
      </>
    );
  }

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/cockpit?${days}`} className="text-sm font-medium text-brand">‹ Cockpit</Link>
      <h1 className="mt-2 text-xl font-semibold">Reports</h1>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include reports.</p> : (
        <>
          <div className="mt-3"><FilterBar fields={['centre']} path="/reports" /></div>
          <nav className="mt-3 flex flex-wrap gap-2" aria-label="Which report">
            {Object.entries(TABS).map(([k, label]) => <Link key={k} href={`/reports?tab=${k}&${days}`} className={`flex h-11 items-center rounded-lg border px-4 text-sm font-medium ${tab === k ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>{label}</Link>)}
          </nav>
          <DayRange from={from} to={to} today={today}><input type="hidden" name="tab" value={tab} /></DayRange>
          <p className="mt-3 text-sm">{formatDateIST(`${from}T12:00:00+05:30`)} to {formatDateIST(`${to}T12:00:00+05:30`)}. Practice records are left out.</p>
          {body}
        </>
      )}
    </StaffShell>
  );
}
