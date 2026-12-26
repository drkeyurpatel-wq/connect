/** What a bill on a loyalty card is for. */
export const LOYALTY_AREAS: [string, string][] = [
  ['opd', 'OPD consult'],
  ['diagnostics', 'Lab or radiology'],
  ['inpatient', 'Hospital stay or package'],
  ['pharmacy', 'Pharmacy'],
  ['health_check', 'Health check'],
];
export const loyaltyArea = (a: string | null) => LOYALTY_AREAS.find(([v]) => v === a)?.[1] ?? 'Other';

/** Card colours by tier, for the card face and badges. */
export const TIER_STYLE: Record<string, { card: string; badge: string }> = {
  teal: { card: 'bg-gradient-to-br from-teal-700 to-teal-900 text-white', badge: 'bg-teal-100 text-teal-900' },
  blue: { card: 'bg-gradient-to-br from-sky-700 to-indigo-900 text-white', badge: 'bg-sky-100 text-sky-900' },
  gold: { card: 'bg-gradient-to-br from-amber-500 to-amber-800 text-white', badge: 'bg-amber-100 text-amber-900' },
  slate: { card: 'bg-gradient-to-br from-slate-600 to-slate-900 text-white', badge: 'bg-slate-200 text-slate-900' },
  rose: { card: 'bg-gradient-to-br from-rose-600 to-rose-900 text-white', badge: 'bg-rose-100 text-rose-900' },
};
export const tierStyle = (colour: string | null | undefined) => TIER_STYLE[colour ?? 'teal'] ?? TIER_STYLE.teal;

/** Rupees typed by staff (Indian commas allowed) to paise; null when not a valid amount. */
export function rupeesToPaise(input: string): number | null {
  const clean = input.replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const paise = Math.round(Number(clean) * 100);
  return Number.isSafeInteger(paise) ? paise : null;
}

export type LoyaltySummary = {
  tier: string; tier_code: string; rank: number; colour: string;
  opd_discount_pct: number; diagnostics_discount_pct: number; inpatient_discount_pct: number; pharmacy_discount_pct: number;
  free_consults: number; free_consults_left: number; free_health_checks: number; free_health_checks_left: number;
  points: number; point_value_paise: number; points_per_100_rupees: number; priority_opd: boolean; helpline: string | null; max_members: number;
  term_starts_on: string; term_ends_on: string; spend_12m_paise: number; next_tier: string | null; next_tier_spend_paise: number | null; next_tier_gap_paise: number | null;
};

export type TierRow = {
  opd_discount_pct: number; diagnostics_discount_pct: number; inpatient_discount_pct: number; pharmacy_discount_pct: number;
  free_consults: number; free_health_checks: number; points_per_100_rupees: number; max_members: number; priority_opd: boolean;
};
/** What a tier gives, one line for each benefit, so that tiers can be compared side by side. `null`: this tier does not give it. */
export const TIER_GIVES: [string, (t: TierRow) => string | null][] = [
  ['Off consults', (t) => (Number(t.opd_discount_pct) > 0 ? `${Number(t.opd_discount_pct)}%` : null)],
  ['Off tests', (t) => (Number(t.diagnostics_discount_pct) > 0 ? `${Number(t.diagnostics_discount_pct)}%` : null)],
  ['Off hospital stays', (t) => (Number(t.inpatient_discount_pct) > 0 ? `${Number(t.inpatient_discount_pct)}%` : null)],
  ['Off medicines', (t) => (Number(t.pharmacy_discount_pct) > 0 ? `${Number(t.pharmacy_discount_pct)}%` : null)],
  ['Free consults a year', (t) => (t.free_consults > 0 ? String(t.free_consults) : null)],
  ['Free health checks a year', (t) => (t.free_health_checks > 0 ? String(t.free_health_checks) : null)],
  ['Points for every ₹100', (t) => (Number(t.points_per_100_rupees) > 0 ? String(Number(t.points_per_100_rupees)) : null)],
  ['First in the OPD queue', (t) => (t.priority_opd ? 'Yes' : null)],
  ['People on the card', (t) => String(t.max_members)],
];

/** One line of what a tier gives, in plain words. */
export function tierBlurb(t: TierRow): string {
  const parts: string[] = [];
  const pct = (n: number) => `${Number(n)}%`;
  const off = [
    Number(t.opd_discount_pct) > 0 ? `${pct(t.opd_discount_pct)} off consults` : '',
    Number(t.diagnostics_discount_pct) > 0 ? `${pct(t.diagnostics_discount_pct)} off tests` : '',
    Number(t.inpatient_discount_pct) > 0 ? `${pct(t.inpatient_discount_pct)} off hospital stays` : '',
    Number(t.pharmacy_discount_pct) > 0 ? `${pct(t.pharmacy_discount_pct)} off medicines` : '',
  ].filter(Boolean);
  if (off.length) parts.push(off.join(', '));
  if (t.free_consults > 0) parts.push(`${t.free_consults} free consult${t.free_consults === 1 ? '' : 's'} a year`);
  if (t.free_health_checks > 0) parts.push(`${t.free_health_checks} free health check${t.free_health_checks === 1 ? '' : 's'} a year`);
  if (Number(t.points_per_100_rupees) > 0) parts.push(`${Number(t.points_per_100_rupees)} point${Number(t.points_per_100_rupees) === 1 ? '' : 's'} per ₹100`);
  if (t.priority_opd) parts.push('priority in OPD');
  parts.push(`up to ${t.max_members} family members`);
  return parts.join(' · ');
}
