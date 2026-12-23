/**
 * Chart colours: Health1 teal first, then the validated categorical order (checked with the dataviz palette validator:
 * lightness, chroma, colour-blind and normal-vision separation all pass; orange, yellow and pink are under 3:1 on white,
 * so every chart carries visible labels or a table view).
 */
export const SERIES = ['#0d9488', '#f47230', '#257de0', '#f2a600', '#6a4ce2', '#ee7fac'] as const;
export const GRID = '#e2e8f0';
export const AXIS = '#64748b';

export type DayRow = { day: string; leads: number; appointments: number; opd: number; advised: number; admitted: number; discharged: number; theatre: number };
export type Part = { label: string; n: number };
export type Breakdown = { by_source: Part[]; opd_by_doctor: Part[]; adm_by_speciality: Part[]; by_payer: Part[]; funnel: { leads: number; booked: number; came: number; advised: number; admitted: number } };

export const METRIC: Record<keyof Omit<DayRow, 'day'>, string> = {
  leads: 'Enquiries', appointments: 'Appointments', opd: 'OPD visits', advised: 'Advised admission', admitted: 'Admitted', discharged: 'Sent home', theatre: 'Theatre cases',
};

/** The time choices on a dashboard. */
export const RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days']] as const;
export function readRange(v: string | undefined): number { return v === '7' ? 7 : v === '90' ? 90 : 30; }

/** "2026-12-22" as "22 Dec". */
export function dayLabel(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]}`;
}

/** Folds a long breakdown into its top n and "Other", so colours never cycle. */
export function topWithOther(parts: Part[], n: number): Part[] {
  if (parts.length <= n) return parts;
  const top = parts.slice(0, n - 1);
  return [...top, { label: 'Other', n: parts.slice(n - 1).reduce((s, p) => s + p.n, 0) }];
}

/** Share as a whole percent, safe for zero. */
export const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
