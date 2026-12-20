import { formatRupees } from '@/lib/format';

export type ReturnRow = {
  campaign_id: string | null; campaign_name: string | null; campaign_code: string | null; kind: string | null; short_code: string | null; source_id: string; source_name: string;
  budget_paise: number | null; clicks: number; leads: number; contacted: number; appointments: number; visits: number; advised: number; admissions: number; spend_paise: number;
};

export const CAMPAIGN_KIND: Record<string, string> = {
  online: 'Online', hoarding: 'Hoarding or banner', print: 'Newspaper or print', radio: 'Radio', camp: 'Camp', sponsorship: 'Sponsorship', other: 'Other',
};

/** Spend divided by a count, in rupees; a dash when there is no spend or nothing to divide by. */
export function costPer(spendPaise: number, count: number): string {
  return spendPaise > 0 && count > 0 ? formatRupees(Math.round(spendPaise / count)) : '—';
}

export const REVIEW_PLATFORM: Record<string, string> = { google: 'Google', practo: 'Practo', justdial: 'Justdial', facebook: 'Facebook', other: 'Other' };
