import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { getStaffProfile } from '@/lib/staff';
import { inWords, type Words } from '@/lib/screen-words';

export type Labels = (key: string, fallback: string) => string;
export type Lang = 'en' | 'gu' | 'hi';

const KEEP_MS = 5 * 60_000;
const kept = new Map<Lang, { at: number; words: Words }>();

/**
 * English label to Gujarati or Hindi. The list is the same for everyone and changes rarely, so the server keeps it for five
 * minutes. Not read at all for English. A label that is not in the list stays in English.
 */
export const getScreenWords = cache(async (): Promise<{ lang: Lang; words: Words }> => wordsFor((await getStaffProfile())?.preferred_language));

/** The words of one language, also for a paper that the patient takes along and that is written in the patient's language. */
export async function wordsFor(language: string | null | undefined): Promise<{ lang: Lang; words: Words }> {
  const lang = (language ?? 'en') as Lang; if (lang !== 'gu' && lang !== 'hi') return { lang: 'en', words: {} };
  const have = kept.get(lang);
  if (have && Date.now() - have.at < KEEP_MS) return { lang, words: have.words };
  const { data } = await createClient().schema('crm').rpc('screen_words', { p_lang: lang });
  const words = (data ?? {}) as Words;
  if (Object.keys(words).length > 0) kept.set(lang, { at: Date.now(), words });
  return { lang, words };
}

/** Turns a fixed English phrase into the signed-in person's language on the server, for the frame and page titles. */
export const getSay = cache(async (): Promise<(english: string) => string> => {
  const { words } = await getScreenWords();
  return (english) => inWords(english, words) ?? english;
});

/** The same for screens that name their labels by key: the English in the code is what is looked up. */
export const getLabels = cache(async (): Promise<Labels> => {
  const say = await getSay();
  return (_key, fallback) => say(fallback);
});
