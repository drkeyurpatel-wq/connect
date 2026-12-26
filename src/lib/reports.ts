import { addDays } from '@/lib/appointments';

type Column = [key: string, label: string, kind?: 'rupees'];
/** `part`: the function gives one object, and this part of it is the table (crm.outlook). */
export type ReportSource = { fn: string; title: string; columns: Column[]; part?: 'days' | 'hospitals' | 'areas' };
/** better: which direction is good news, so the change can be shown in green or red. */
export type Headline = { fn: string; items: [key: string, label: string, better?: 'up' | 'down'][] };
export type ReportTab = { label: string; sources: ReportSource[]; headline?: Headline; dated: boolean };

/** What each Reports tab reads, which of its numbers are compared with the days before, and the columns of its download. */
export const REPORT_TABS: Record<string, ReportTab> = {
  calls: {
    label: 'Call centre', dated: true,
    headline: { fn: 'report_calls_summary', items: [['leads', 'New leads', 'up'], ['answered_in_5_minutes', 'First call within 5 minutes', 'up'], ['missed_calls', 'Missed calls', 'down'], ['missed_returned', 'Missed calls called back', 'up']] },
    sources: [
      { fn: 'report_calls_summary', title: 'Summary', columns: [['leads', 'New leads'], ['first_response_median_minutes', 'Usual minutes to first call'], ['answered_in_5_minutes', 'First call within 5 minutes'], ['missed_calls', 'Missed calls'], ['missed_returned', 'Missed calls called back'], ['return_median_minutes', 'Usual minutes to call back']] },
      { fn: 'report_calls', title: 'By agent', columns: [['staff_name', 'Agent'], ['calls_out', 'Calls made'], ['calls_in', 'Calls taken'], ['connected', 'Connected'], ['talk_minutes', 'Talk minutes'], ['appointments', 'Appointments booked']] },
    ],
  },
  opd: {
    label: 'OPD', dated: true,
    headline: { fn: 'report_opd', items: [['visits', 'Visits', 'up'], ['new_patients', 'New patients', 'up'], ['no_outcome', 'No outcome recorded', 'down'], ['no_shows', 'Did not come', 'down']] },
    sources: [
      { fn: 'report_opd', title: 'By doctor', columns: [['consultant_name', 'Doctor'], ['visits', 'Visits'], ['new_patients', 'New patients'], ['walk_ins', 'Walk-ins'], ['no_outcome', 'No outcome recorded'], ['median_wait_minutes', 'Usual wait in minutes'], ['appointments', 'Appointments that are over'], ['no_shows', 'Did not come']] },
      { fn: 'report_opd_outcomes', title: 'What the visits ended in', columns: [['outcome_name', 'Outcome'], ['visits', 'Visits']] },
    ],
  },
  conversion: {
    label: 'OPD to admission', dated: true,
    headline: { fn: 'report_conversion', items: [['advised', 'Admissions advised', 'up'], ['converted', 'Admitted', 'up'], ['lost', 'Lost', 'down']] },
    sources: [
      { fn: 'report_conversion', title: 'By doctor', columns: [['consultant_name', 'Doctor'], ['advised', 'Advised'], ['converted', 'Admitted'], ['lost', 'Lost'], ['deciding', 'Still deciding'], ['value_advised', 'Estimate value advised (Rs)', 'rupees'], ['value_converted', 'Estimate value admitted (Rs)', 'rupees'], ['value_lost', 'Estimate value lost (Rs)', 'rupees'], ['median_days_to_admit', 'Usual days to admit']] },
      { fn: 'report_lost_reasons', title: 'Why patients were lost', columns: [['reason_name', 'Reason'], ['cases', 'Cases'], ['value_paise', 'Estimate value (Rs)', 'rupees']] },
    ],
  },
  beds: {
    label: 'Beds and stay', dated: true,
    headline: { fn: 'report_stays', items: [['went_home', 'Went home', 'up'], ['stayed_longer', 'Stayed longer than expected', 'down']] },
    sources: [
      { fn: 'report_stays', title: 'By centre', columns: [['centre_name', 'Centre'], ['went_home', 'Went home'], ['average_stay_days', 'Average stay in days'], ['average_expected_days', 'Average expected stay in days'], ['stayed_longer', 'Stayed longer than expected'], ['inpatients_now', 'In-patients now'], ['long_stay_now', 'Long stay now']] },
      { fn: 'report_beds', title: 'By ward', columns: [['ward_name', 'Ward'], ['beds', 'Beds'], ['occupied', 'In use'], ['cleaning', 'Being cleaned'], ['ready', 'Ready'], ['held_or_blocked', 'Held or blocked'], ['cleans', 'Cleans done'], ['clean_median_minutes', 'Usual cleaning minutes']] },
    ],
  },
  theatre: {
    label: 'Theatre', dated: true,
    headline: { fn: 'report_theatre', items: [['cases', 'Cases', 'up'], ['cancelled', 'Cancelled', 'down'], ['first_cases_on_time', 'First cases on time', 'up']] },
    sources: [
      { fn: 'report_theatre', title: 'By theatre', columns: [['theatre_name', 'Theatre'], ['cases', 'Cases'], ['cancelled', 'Cancelled'], ['emergencies', 'Emergencies'], ['first_cases', 'First cases'], ['first_cases_on_time', 'First cases on time'], ['turnaround_median_minutes', 'Usual minutes between cases'], ['used_minutes', 'Minutes in use']] },
      { fn: 'report_theatre_reasons', title: 'Why cases were late or cancelled', columns: [['kind', 'Late or cancelled'], ['reason_name', 'Reason'], ['cases', 'Cases']] },
    ],
  },
  discharge: {
    label: 'Discharge steps', dated: true,
    headline: { fn: 'report_discharge_steps', items: [['done', 'Steps done', 'up'], ['late', 'Steps done late', 'down']] },
    sources: [{ fn: 'report_discharge_steps', title: 'By step', columns: [['step_name', 'Step'], ['done', 'Done'], ['median_minutes', 'Usual minutes'], ['p90_minutes', 'Slow cases, minutes'], ['late', 'Late']] }],
  },
  experience: {
    label: 'Patient experience', dated: true,
    headline: { fn: 'report_experience', items: [['rounds', 'Bedside rounds', 'up'], ['complaints_opened', 'Complaints opened', 'down'], ['complaints_closed_in_time', 'Complaints solved in time', 'up'], ['low_scores', 'Scores of 6 or lower', 'down']] },
    sources: [{ fn: 'report_experience', title: 'By centre', columns: [['centre_name', 'Centre'], ['rounds', 'Rounds'], ['doctor', 'Doctor (of 5)'], ['nursing', 'Nursing (of 5)'], ['room', 'Room (of 5)'], ['food', 'Food (of 5)'], ['billing', 'Billing (of 5)'], ['complaints_opened', 'Complaints opened'], ['complaints_closed', 'Complaints solved'], ['complaints_closed_in_time', 'Solved in time'], ['complaints_open_now', 'Open now'], ['discharge_score', 'Score at discharge (of 10)'], ['discharge_answers', 'Answers at discharge'], ['day30_score', 'Score at day 30 (of 10)'], ['day30_answers', 'Answers at day 30'], ['low_scores', 'Scores of 6 or lower'], ['review_rating', 'Public review rating'], ['reviews', 'Public reviews']] }, { fn: 'report_topics', title: 'What patients complain about', columns: [['topic', 'About'], ['grievances', 'Grievances'], ['feedback', 'Feedback of 6 or less'], ['reviews', 'Reviews of 3 stars or less']] }],
  },
  followup: {
    label: 'Follow-up', dated: true,
    headline: { fn: 'report_followup', items: [['day1_done', 'Day 1 calls done', 'up'], ['visits_booked', 'Follow-up visits booked', 'up'], ['missed', 'Missed', 'down'], ['came_back_in_30_days', 'Came back within 30 days', 'down']] },
    sources: [{ fn: 'report_followup', title: 'By centre', columns: [['centre_name', 'Centre'], ['day1_due', 'Day 1 calls due'], ['day1_done', 'Day 1 calls done'], ['visits_due', 'Follow-up visits due'], ['visits_booked', 'Follow-up visits booked'], ['missed', 'Missed'], ['concerns', 'Patients with a concern'], ['recalls_due', 'Recalls due'], ['recalls_booked', 'Recalls booked'], ['went_home', 'Went home'], ['came_back_in_30_days', 'Came back within 30 days']] }],
  },
  outcomes: {
    label: 'Outcome scores', dated: true,
    headline: { fn: 'report_outcomes', items: [['answers', 'Outcome answers taken', 'up']] },
    sources: [{ fn: 'report_outcomes', title: 'By doctor', columns: [['consultant_name', 'Doctor'], ['questionnaire_name', 'Questions'], ['day_offset', 'Day after discharge'], ['answers', 'Answers'], ['average_score', 'Average score'], ['best_score', 'Best'], ['worst_score', 'Worst']] }],
  },
  network: {
    label: 'Referring doctors', dated: true,
    headline: { fn: 'report_referrers', items: [['referred', 'Patients sent', 'up'], ['admitted', 'Admitted', 'up'], ['visits', 'Visits by our team', 'up']] },
    sources: [{ fn: 'report_referrers', title: 'By referring doctor', columns: [['referrer_name', 'Referring doctor'], ['area', 'Area'], ['tier', 'Tier'], ['referred', 'Patients sent'], ['seen', 'Seen in OPD'], ['admitted', 'Admitted'], ['visits', 'Visits by our team']] }],
  },
  tasks: {
    label: 'Work done in time', dated: true,
    headline: { fn: 'report_tasks', items: [['closed', 'Work closed', 'up'], ['in_time', 'Closed in time', 'up'], ['open_late', 'Open and late now', 'down']] },
    sources: [{ fn: 'report_tasks', title: 'By person', columns: [['role_name', 'Role'], ['staff_name', 'Person'], ['closed', 'Closed'], ['in_time', 'In time'], ['late_closed', 'Closed late'], ['open_late', 'Open and late now']] }],
  },
  quality: {
    label: 'Things to tidy', dated: false,
    sources: [{ fn: 'report_data_quality', title: 'As of now', columns: [['code', 'What'], ['items', 'How many']] }],
  },
  ahead: {
    label: 'Next two weeks', dated: false,
    sources: [
      { fn: 'outlook', part: 'days', title: 'Day by day', columns: [['on', 'Day'], ['opd_mid', 'OPD visits expected'], ['opd_low', 'Lowest of four weeks'], ['opd_high', 'Highest of four weeks'], ['opd_booked', 'OPD booked'], ['places', 'Appointment times'], ['admitted_mid', 'Admissions expected'], ['admitted_low', 'Lowest of four weeks'], ['admitted_high', 'Highest of four weeks'], ['admitted_booked', 'Admissions planned'], ['operated_mid', 'Operations expected'], ['operated_low', 'Lowest of four weeks'], ['operated_high', 'Highest of four weeks'], ['operated_booked', 'Operations booked']] },
      { fn: 'outlook', part: 'hospitals', title: 'By hospital', columns: [['name', 'Hospital'], ['opd_last', 'OPD visits, last 7 days'], ['opd_next', 'OPD visits, next 7 days'], ['opd_booked', 'OPD booked'], ['places', 'Appointment times'], ['admitted_last', 'Admissions, last 7 days'], ['admitted_next', 'Admissions, next 7 days'], ['admitted_booked', 'Admissions planned'], ['operated_last', 'Operations, last 7 days'], ['operated_next', 'Operations, next 7 days'], ['operated_booked', 'Operations booked']] },
      { fn: 'outlook', part: 'areas', title: 'OPD by speciality', columns: [['name', 'Speciality'], ['week', 'Visits in a usual week'], ['booked', 'Booked, next 7 days'], ['places', 'Appointment times, next 7 days']] },
    ],
  },
};

/** The same number of days, ending the day before the chosen days begin. */
export function previousDays(from: string, to: string): { from: string; to: string; days: number } {
  const days = Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86400_000) + 1;
  const prevTo = addDays(from, -1);
  return { from: addDays(prevTo, -(Math.max(days, 1) - 1)), to: prevTo, days: Math.max(days, 1) };
}

export function sumOf(rows: Record<string, unknown>[], key: string): number {
  return rows.reduce((t, r) => t + (Number(r[key]) || 0), 0);
}

export type Change = { label: string; now: number; before: number; text: string; tone: 'good' | 'bad' | 'same' };
/** One line per headline number: now, before, and whether the move is good news. */
export function compare(headline: Headline, now: Record<string, unknown>[], before: Record<string, unknown>[]): Change[] {
  return headline.items.map(([key, label, better]) => {
    const a = sumOf(now, key); const b = sumOf(before, key); const d = a - b;
    const text = d === 0 ? 'same' : `${d > 0 ? 'up' : 'down'} ${Math.abs(d)}${b > 0 ? ` (${Math.round((Math.abs(d) * 100) / b)}%)` : ''}`;
    const tone = d === 0 || !better ? 'same' : (d > 0) === (better === 'up') ? 'good' : 'bad';
    return { label, now: a, before: b, text, tone };
  });
}
