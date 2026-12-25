import { ChartsBlock } from '@/components/charts/ChartsBlock';
import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST, formatRupeesShort } from '@/lib/format';
import { readDay, todayIST } from '@/lib/appointments';
import { minutes, openLink, percent } from '@/lib/cockpit';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { Block, DayRange, Num } from '../cockpit/Parts';
import { compare, previousDays, REPORT_TABS, type Change } from '@/lib/reports';
import { formatDateIST as day } from '@/lib/format';

const TABS: Record<string, string> = { calls: 'Call centre', opd: 'OPD', conversion: 'OPD to admission', beds: 'Beds and stay', theatre: 'Theatre', discharge: 'Discharge steps', experience: 'Patient experience', followup: 'Follow-up', outcomes: 'Outcome scores', network: 'Referring doctors', tasks: 'Work done in time', quality: 'Things to tidy' };
const QUALITY: Record<string, { label: string; to: string }> = {
  leads_unowned: { label: 'Open leads given to nobody', to: '/leads?view=nobody' },
  leads_no_first_call: { label: 'Leads older than a day with no first call', to: '/leads?stage=new&view=late' },
  appointments_not_closed: { label: 'Past appointments still marked as booked', to: '/appointments' },
  visits_no_outcome: { label: 'OPD visits from earlier days with no outcome', to: '/opd' },
  cases_no_estimate: { label: 'Admissions advised over a day ago with no estimate', to: '/cases' },
  stays_no_discharge_date: { label: 'In-patients with no expected discharge date', to: '/inpatients' },
};
type Opd = { consultant_id: string; consultant_name: string; centre_id: string; visits: number; new_patients: number; walk_ins: number; no_outcome: number; median_wait_minutes: number | null; appointments: number; no_shows: number };
type Conv = { consultant_id: string; consultant_name: string; centre_id: string; advised: number; converted: number; lost: number; deciding: number; value_advised: number; value_converted: number; value_lost: number; median_days_to_admit: number | null };
type Step = { step_name: string; done: number; median_minutes: number | null; p90_minutes: number | null; late: number };
type Agent = { staff_name: string; calls_out: number; calls_in: number; connected: number; talk_minutes: number; appointments: number };
type CallSum = { leads: number; first_response_median_minutes: number | null; answered_in_5_minutes: number; missed_calls: number; missed_returned: number; return_median_minutes: number | null };
type Ward = { ward_id: string; ward_name: string; centre_id: string; beds: number; occupied: number; cleaning: number; ready: number; held_or_blocked: number; cleans: number; clean_median_minutes: number | null };
type Stay = { centre_id: string; centre_name: string; went_home: number; average_stay_days: number | null; average_expected_days: number | null; stayed_longer: number; inpatients_now: number; long_stay_now: number };
type Theatre = { theatre_id: string; theatre_name: string; centre_id: string; cases: number; cancelled: number; emergencies: number; first_cases: number; first_cases_on_time: number; turnaround_median_minutes: number | null; used_minutes: number };
type Exp = { centre_id: string; centre_name: string; rounds: number; doctor: number | null; nursing: number | null; room: number | null; food: number | null; billing: number | null; complaints_opened: number; complaints_closed: number; complaints_closed_in_time: number; complaints_open_now: number; discharge_score: number | null; discharge_answers: number; day30_score: number | null; day30_answers: number; low_scores: number; review_rating: number | null; reviews: number };
type Follow = { centre_id: string; centre_name: string; day1_due: number; day1_done: number; visits_due: number; visits_booked: number; missed: number; concerns: number; recalls_due: number; recalls_booked: number; went_home: number; came_back_in_30_days: number };
type Ref = { referrer_id: string; referrer_name: string; area: string | null; tier: string; referred: number; seen: number; admitted: number; visits: number };
const score = (v: number | null, of: number) => (v === null ? '—' : `${Number(v).toFixed(1)} of ${of}`);
type Outcome = { consultant_id: string; consultant_name: string; centre_id: string; questionnaire_name: string; day_offset: number; answers: number; average_score: number | null; best_score: number | null; worst_score: number | null };
type Work = { role_name: string; staff_name: string; closed: number; in_time: number; late_closed: number; open_late: number };

type ChartKey = 'leads' | 'appointments' | 'opd' | 'advised' | 'admitted' | 'discharged' | 'theatre';
/** The trend shown above each report: from the first day chosen up to today. */
const REPORT_CHART: Record<string, { keys: ChartKey[]; title: string; extras?: ('funnel' | 'source' | 'payer' | 'speciality' | 'doctor')[] } | undefined> = {
  opd: { keys: ['appointments', 'opd'], title: 'Appointments and OPD visits by day', extras: ['doctor'] },
  conversion: { keys: ['advised', 'admitted'], title: 'Admissions advised and admitted by day', extras: ['funnel', 'payer'] },
  discharge: { keys: ['admitted', 'discharged'], title: 'Admissions and discharges by day' },
  beds: { keys: ['admitted', 'discharged'], title: 'Admissions and discharges by day', extras: ['speciality'] },
  theatre: { keys: ['theatre'], title: 'Theatre cases by day' },
  calls: { keys: ['leads', 'appointments'], title: 'Enquiries and appointments by day', extras: ['source', 'funnel'] },
};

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
  const card = 'card p-4';
  const none = (text: string) => <p className="mt-4 card p-4 text-sm text-slate-600">{text}</p>;

  // The headline numbers of this tab against the same number of days just before.
  const prev = previousDays(from, to);
  const headline = REPORT_TABS[tab]?.headline;
  let changes: Change[] = [];
  if (can && headline) {
    const [nowRows, beforeRows] = await Promise.all([
      get<Record<string, unknown>>(headline.fn),
      get<Record<string, unknown>>(headline.fn, { p_from: prev.from, p_to: prev.to, p_centre: filters.centre ?? null }),
    ]);
    changes = compare(headline, nowRows, beforeRows);
  }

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
  } else if (tab === 'calls') {
    const [agents, sums] = await Promise.all([get<Agent>('report_calls'), get<CallSum>('report_calls_summary')]);
    const t = sums[0];
    body = (
      <>
        {t ? (
          <section className={`mt-4 ${card}`}>
            <Block title="Leads in these days">
              <Num n={t.leads} label="Leads" />
              <Num n={minutes(t.first_response_median_minutes)} label="Usual time to first call" />
              <Num n={percent(t.answered_in_5_minutes, t.leads)} label="First call within 5 minutes" />
            </Block>
            <Block title="Missed calls">
              <Num n={t.missed_calls} label="Missed" href="/calls" warn={t.missed_calls > t.missed_returned} />
              <Num n={t.missed_returned} label="Called back" />
              <Num n={minutes(t.return_median_minutes)} label="Usual time to call back" />
            </Block>
          </section>
        ) : null}
        {agents.length === 0 ? none('No calls or bookings by any agent in these days.') : (
          <ul className="mt-3 space-y-3">
            {agents.map((a) => (
              <li key={a.staff_name} className={card}>
                <p className="break-words text-base font-semibold">{a.staff_name}</p>
                <Block title="Calls">
                  <Num n={a.calls_out} label="Calls made" />
                  <Num n={a.calls_in} label="Calls taken" />
                  <Num n={percent(a.connected, a.calls_out + a.calls_in)} label="Connected" />
                  <Num n={`${a.talk_minutes} min`} label="Talk time" />
                  <Num n={a.appointments} label="Appointments booked" />
                </Block>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  } else if (tab === 'beds') {
    const [wards, stays] = await Promise.all([get<Ward>('report_beds'), get<Stay>('report_stays')]);
    body = (
      <>
        <ul className="mt-4 space-y-3">
          {stays.map((c) => (
            <li key={c.centre_id} className={card}>
              <p className="text-base font-semibold">{c.centre_name}</p>
              <Block title="Stays">
                <Num n={c.inpatients_now} label="In-patients now" href={openLink('/inpatients', { centre: c.centre_id })} />
                <Num n={c.long_stay_now} label="Staying longer than expected" href={openLink('/inpatients', { centre: c.centre_id })} warn={c.long_stay_now > 0} />
                <Num n={c.went_home} label="Went home, days chosen" />
                <Num n={c.average_stay_days === null ? '—' : `${Number(c.average_stay_days)} days`} label="Average stay" />
                <Num n={c.average_expected_days === null ? '—' : `${Number(c.average_expected_days)} days`} label="Average expected" />
                <Num n={c.stayed_longer} label="Stayed longer than expected" warn={c.stayed_longer > 0} />
              </Block>
            </li>
          ))}
        </ul>
        {wards.length === 0 ? none('No wards are set up yet. Add wards and beds under Settings.') : (
          <ul className="mt-3 space-y-3">
            {wards.map((w) => (
              <li key={w.ward_id} className={card}>
                <p className="break-words text-base font-semibold">{w.ward_name}</p>
                <Block title="Beds now">
                  <Num n={`${w.occupied} of ${w.beds}`} label="In use" href={openLink('/beds', { centre: w.centre_id })} />
                  <Num n={percent(w.occupied, w.beds)} label="Occupancy" />
                  <Num n={w.ready} label="Ready" />
                  <Num n={w.cleaning} label="Being cleaned" />
                  <Num n={w.held_or_blocked} label="Held or blocked" />
                  <Num n={w.cleans > 0 ? minutes(w.clean_median_minutes) : '—'} label={`Usual cleaning time (${w.cleans})`} warn={(w.clean_median_minutes ?? 0) > 30} />
                </Block>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  } else if (tab === 'theatre') {
    const [rows, reasons] = await Promise.all([get<Theatre>('report_theatre'), get<{ kind: string; reason_name: string; cases: number }>('report_theatre_reasons')]);
    body = rows.length === 0 ? none('No theatres are set up yet. Add them under Settings.') : (
      <>
        <ul className="mt-4 space-y-3">
          {rows.map((r) => (
            <li key={r.theatre_id} className={card}>
              <p className="break-words text-base font-semibold">{r.theatre_name}</p>
              <Block title="Cases in these days">
                <Num n={r.cases} label="Cases" href={openLink('/ot', { centre: r.centre_id })} />
                <Num n={r.emergencies} label="Emergencies" />
                <Num n={r.cancelled} label="Cancelled" warn={r.cancelled > 0} />
                <Num n={percent(r.first_cases_on_time, r.first_cases)} label={`First case on time (${r.first_cases} days)`} />
                <Num n={minutes(r.turnaround_median_minutes)} label="Usual gap between cases" />
                <Num n={minutes(r.used_minutes)} label="Time in use" />
              </Block>
            </li>
          ))}
        </ul>
        {reasons.length > 0 ? (
          <section className={`mt-3 ${card}`}>
            <h2 className="text-base font-semibold">Why cases were late or cancelled</h2>
            <ul className="mt-2 space-y-1">
              {reasons.map((m) => <li key={`${m.kind}-${m.reason_name}`} className="flex justify-between gap-3 text-sm"><span>{m.kind === 'cancelled' ? 'Cancelled' : 'Late'}: {m.reason_name}</span><span className="font-semibold">{m.cases}</span></li>)}
            </ul>
          </section>
        ) : null}
      </>
    );
  } else if (tab === 'experience') {
    const rows = await get<Exp>('report_experience');
    body = rows.length === 0 ? none('No centre to show.') : (
      <ul className="mt-4 space-y-3">
        {rows.map((c) => {
          const go = (path: string) => openLink(path, { centre: c.centre_id });
          return (
            <li key={c.centre_id} className={card}>
              <p className="text-base font-semibold">{c.centre_name}</p>
              <Block title={`Bedside rounds (${c.rounds})`}>
                <Num n={score(c.doctor, 5)} label="Doctor" /><Num n={score(c.nursing, 5)} label="Nursing" /><Num n={score(c.room, 5)} label="Room" />
                <Num n={score(c.food, 5)} label="Food" /><Num n={score(c.billing, 5)} label="Billing clarity" />
              </Block>
              <Block title="Complaints">
                <Num n={c.complaints_opened} label="Opened, days chosen" />
                <Num n={percent(c.complaints_closed_in_time, c.complaints_opened)} label="Closed in time" />
                <Num n={c.complaints_open_now} label="Open now" href={go('/inpatients')} warn={c.complaints_open_now > 0} />
              </Block>
              <Block title="Feedback and reviews">
                <Num n={score(c.discharge_score, 10)} label={`At discharge (${c.discharge_answers})`} href={c.discharge_answers > 0 ? go('/surveys') : undefined} />
                <Num n={score(c.day30_score, 10)} label={`At day 30 (${c.day30_answers})`} href={c.day30_answers > 0 ? go('/surveys') : undefined} />
                <Num n={c.low_scores} label="Scores of 6 or lower" href={c.low_scores > 0 ? go('/surveys') : undefined} warn={c.low_scores > 0} />
                <Num n={c.review_rating === null ? '—' : `${Number(c.review_rating).toFixed(1)} ★`} label={`Public reviews (${c.reviews})`} href={c.reviews > 0 ? go('/marketing/reviews') : undefined} />
              </Block>
            </li>
          );
        })}
      </ul>
    );
  } else if (tab === 'followup') {
    const rows = await get<Follow>('report_followup');
    body = rows.length === 0 ? none('No centre to show.') : (
      <ul className="mt-4 space-y-3">
        {rows.map((c) => {
          const go = openLink('/followups', { centre: c.centre_id });
          return (
            <li key={c.centre_id} className={card}>
              <p className="text-base font-semibold">{c.centre_name}</p>
              <Block title="Follow-ups due in these days">
                <Num n={`${c.day1_done} of ${c.day1_due}`} label="Day 1 calls done" href={go} />
                <Num n={percent(c.day1_done, c.day1_due)} label="Day 1 calls done" warn={c.day1_due > 0 && c.day1_done / c.day1_due < 0.9} />
                <Num n={`${c.visits_booked} of ${c.visits_due}`} label="Follow-up visits booked" href={go} />
                <Num n={c.missed} label="Missed" href={go} warn={c.missed > 0} />
                <Num n={c.concerns} label="Patients with a concern" href={go} warn={c.concerns > 0} />
                <Num n={`${c.recalls_booked} of ${c.recalls_due}`} label="Recalls booked" href={go} />
              </Block>
              <Block title="Coming back">
                <Num n={c.went_home} label="Went home, days chosen" />
                <Num n={c.came_back_in_30_days} label="Came back within 30 days" warn={c.came_back_in_30_days > 0} />
                <Num n={percent(c.came_back_in_30_days, c.went_home)} label="Share who came back" />
              </Block>
            </li>
          );
        })}
      </ul>
    );
  } else if (tab === 'outcomes') {
    const rows = await get<Outcome>('report_outcomes');
    const byDoctor = rows.reduce<Record<string, Outcome[]>>((m, r) => ({ ...m, [r.consultant_id]: [...(m[r.consultant_id] ?? []), r] }), {});
    body = rows.length === 0 ? none('No outcome answers were taken in these days. They are asked at 90, 180 and 365 days after discharge from the follow-up list.') : (
      <ul className="mt-4 space-y-3">
        {Object.values(byDoctor).map((list) => (
          <li key={list[0].consultant_id} className={card}>
            <p className="text-base font-semibold">{list[0].consultant_name}</p>
            <ul className="mt-2 divide-y divide-slate-100">
              {list.map((r) => (
                <li key={`${r.questionnaire_name}-${r.day_offset}`} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                  <span>{r.questionnaire_name} · day {r.day_offset}</span>
                  <span><span className="text-lg font-semibold">{r.average_score ?? '—'}</span> average · {r.answers} answer{r.answers === 1 ? '' : 's'} · best {r.best_score ?? '—'}, worst {r.worst_score ?? '—'}</span>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs text-slate-600">Scores are on each questionnaire&apos;s own scale. Compare a doctor with the same questions on the same day, not across questionnaires.</p>
          </li>
        ))}
      </ul>
    );
  } else if (tab === 'network') {
    const rows = await get<Ref>('report_referrers');
    const sum = rows.reduce((t, r) => ({ referred: t.referred + r.referred, admitted: t.admitted + r.admitted }), { referred: 0, admitted: 0 });
    body = rows.length === 0 ? none('No referring doctors yet. Add them under Network.') : (
      <>
        <p className="mt-4 text-sm">{sum.referred} {sum.referred === 1 ? 'patient' : 'patients'} referred in these days, {sum.admitted} admitted. No fee or payout is recorded anywhere.</p>
        <ul className="mt-3 space-y-3">
          {rows.map((r) => (
            <li key={r.referrer_id} className={card}>
              <Link href={`/network/referrers/${r.referrer_id}`} className="break-words text-base font-semibold text-brand underline">{r.referrer_name}</Link>
              <p className="text-sm text-slate-600">{[r.tier, r.area].filter(Boolean).join(' · ')}</p>
              <Block title="In these days">
                <Num n={r.referred} label="Patients sent" /><Num n={r.seen} label="Seen in OPD" /><Num n={r.admitted} label="Admitted" /><Num n={r.visits} label="Visits by our team" />
              </Block>
            </li>
          ))}
        </ul>
      </>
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
      <h1 className="mt-2 page-title">Reports</h1>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include reports.</p> : (
        <>
          <div className="mt-3"><FilterBar fields={['centre']} path="/reports" /></div>
          <nav className="mt-3 flex flex-wrap gap-2" aria-label="Which report">
            {Object.entries(TABS).map(([k, label]) => <Link key={k} href={`/reports?tab=${k}&${days}`} className={`flex h-11 items-center rounded-lg border px-4 text-sm font-medium ${tab === k ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>{label}</Link>)}
          </nav>
          <DayRange from={from} to={to} today={today}><input type="hidden" hidden name="tab" value={tab} /></DayRange>
          <p className="mt-3 text-sm">{formatDateIST(`${from}T12:00:00+05:30`)} to {formatDateIST(`${to}T12:00:00+05:30`)}. Practice records are left out.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a href={`/reports/export?tab=${tab}&${days}`} className="flex h-11 items-center rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold">Download for Excel</a>
            <span className="text-xs text-slate-500">The same days and centre as on screen. Each download is written to the log.</span>
          </div>
          {changes.length > 0 ? (
            <section className={`mt-3 ${card}`}>
              <h2 className="text-base font-semibold">Against the {prev.days === 1 ? 'day' : `${prev.days} days`} before</h2>
              <p className="text-xs text-slate-500">{day(prev.from)}{prev.from !== prev.to ? ` to ${day(prev.to)}` : ''}</p>
              <ul className="mt-2 divide-y divide-slate-100">
                {changes.map((c) => (
                  <li key={c.label} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0">{c.label}</span>
                    <span className="shrink-0 text-right">
                      <span className="font-semibold">{c.now}</span> <span className="text-slate-500">was {c.before}</span>{' '}
                      <span className={`font-semibold ${c.tone === 'good' ? 'text-emerald-700' : c.tone === 'bad' ? 'text-red-700' : 'text-slate-600'}`}>{c.text}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {REPORT_CHART[tab] ? <div className="mt-4"><ChartsBlock keys={REPORT_CHART[tab]!.keys} title={REPORT_CHART[tab]!.title} days={Math.min(120, Math.max(7, Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000) + 1))} extras={REPORT_CHART[tab]!.extras} /></div> : null}
          {body}
        </>
      )}
    </StaffShell>
  );
}
