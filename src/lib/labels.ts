import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { getStaffProfile } from '@/lib/staff';

export type Labels = (key: string, fallback: string) => string;
type Row = { key: string; en: string; gu: string | null; hi: string | null };

/** The word list, read once per screen and shared by labels and screen words. Not read at all for English. */
const getRows = cache(async (): Promise<Row[]> => {
  const { data } = await createClient().schema('crm').from('translation').select('key, en, gu, hi').is('deleted_at', null).limit(3000);
  return (data ?? []) as Row[];
});

/**
 * Screen labels in the signed-in person's language, from crm.translation.
 * A label with no Gujarati or Hindi text, or a key not in the table, shows the English given in the code.
 */
export const getLabels = cache(async (): Promise<Labels> => {
  const profile = await getStaffProfile();
  const lang = profile?.preferred_language ?? 'en';
  if (lang !== 'gu' && lang !== 'hi') return (_key, fallback) => fallback;
  const map = new Map<string, string>();
  for (const row of await getRows()) map.set(row.key, (lang === 'gu' ? row.gu : row.hi) || row.en);
  return (key, fallback) => map.get(key) ?? fallback;
});

export type ScreenWords = { lang: 'gu' | 'hi'; words: Record<string, string> } | null;

/**
 * Every English label that has Gujarati or Hindi wording, for the signed-in person's language.
 * Nothing is returned for English. The screen swaps labels that match exactly; anything not in the table stays in English.
 */
export const getScreenWords = cache(async (): Promise<ScreenWords> => {
  const profile = await getStaffProfile();
  const lang = profile?.preferred_language ?? 'en';
  if (lang !== 'gu' && lang !== 'hi') return null;
  const words: Record<string, string> = {};
  for (const row of await getRows()) {
    const to = lang === 'gu' ? row.gu : row.hi;
    if (to && to !== row.en) words[row.en] = to;
  }
  return { lang, words };
});
