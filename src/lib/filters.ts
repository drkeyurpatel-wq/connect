import { cookies } from 'next/headers';

export const FILTER_COOKIE = 'h1_filters';

/** The common filters. One selection is kept for the whole app and follows the user between screens. */
export type Filters = {
  centre?: string;
  team?: string;
  speciality?: string;
  consultant?: string;
  payer?: string;
  source?: string;
  from?: string;
  to?: string;
};

export const FILTER_KEYS = ['centre', 'team', 'speciality', 'consultant', 'payer', 'source', 'from', 'to'] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

export function getFilters(): Filters {
  try {
    const raw = cookies().get(FILTER_COOKIE)?.value;
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Filters = {};
    for (const key of FILTER_KEYS) {
      const v = parsed[key];
      if (typeof v === 'string' && v.length > 0 && v.length <= 40) out[key] = v;
    }
    return out;
  } catch {
    return {};
  }
}
