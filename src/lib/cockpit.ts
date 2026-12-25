/** One consultant's numbers, as crm.consultant_grid returns them. */
export type GridRow = {
  consultant_id: string; consultant_name: string; centre_id: string; centre_name: string; speciality_name: string; is_visiting: boolean;
  opd_booked_today: number; opd_seen_today: number; opd_waiting_now: number; inpatients: number; ot_today: number; discharges_planned_today: number; discharges_done_today: number;
  appointments: number; appointments_kept: number; opd_visits: number; advised: number; advised_converted: number; admitted: number; open_cases: number; open_estimate_paise: number | null; open_over_7_days: number;
  long_stay: number; open_complaints: number; round_score: number | null;
  discharges: number; discharge_median_minutes: number | null; fit_marked: number; fit_before_10: number;
  followups_missed: number; feedback_score: number | null; feedback_count: number; review_rating: number | null; review_count: number;
};

/** One centre's numbers, as crm.centre_cockpit returns them. */
export type CentreRow = {
  centre_id: string; centre_name: string; leads: number; leads_contacted: number; appointments: number; opd_visits: number; advised: number; admitted: number;
  beds: number; beds_occupied: number; inpatients: number; long_stay: number; discharges_due_today: number; discharges_in_progress: number; discharges: number; discharge_median_minutes: number | null;
  late_tasks: number; escalated_tasks: number; open_complaints: number; low_reviews_waiting: number; feedback_score: number | null; feedback_count: number;
};

export function percent(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—';
}

/** Minutes as "1 h 20 min". */
export function minutes(m: number | null): string {
  if (m === null || m === undefined) return '—';
  const h = Math.floor(m / 60);
  return h > 0 ? `${h} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`;
}

/** Screens a cockpit number may open. Anything else is refused. */
export const OPEN_TARGETS = ['/appointments', '/opd', '/inpatients', '/ot', '/discharge', '/cases', '/surveys', '/followups', '/beds', '/marketing/reviews', '/marketing', '/complaints', '/cockpit/consultants', '/cockpit/late', '/reports'] as const;

/** A link that sets the centre or consultant filter and then opens a list screen. */
export function openLink(to: string, pick: { centre?: string; consultant?: string }): string {
  const q = new URLSearchParams({ to });
  if (pick.centre) q.set('centre', pick.centre);
  if (pick.consultant) q.set('consultant', pick.consultant);
  return `/cockpit/open?${q.toString()}`;
}

export const SORTS: Record<string, { label: string; value: (r: GridRow) => number | string }> = {
  name: { label: 'Name', value: (r) => r.consultant_name },
  inpatients: { label: 'In-patients', value: (r) => -r.inpatients },
  opd_visits: { label: 'OPD visits', value: (r) => -r.opd_visits },
  advised: { label: 'Admissions advised', value: (r) => -r.advised },
  admitted: { label: 'Admitted', value: (r) => -r.admitted },
  open_value: { label: 'Open estimate value', value: (r) => -Number(r.open_estimate_paise ?? 0) },
  waiting_7: { label: 'Advised over 7 days ago', value: (r) => -r.open_over_7_days },
  feedback: { label: 'Feedback score', value: (r) => -(r.feedback_score ?? -1) },
};
