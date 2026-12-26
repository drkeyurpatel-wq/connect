/**
 * The words of an advertisement. The lists are in Settings (crm.ad_word); the database decides with the same reading (crm_private.ad_check),
 * this file only shows it while a person is still writing.
 */
export type AdWord = { word: string; why: string; stop: boolean };
export type AdPlace = 'whatsapp' | 'meta_title' | 'meta_text' | 'google_title' | 'google_text';
/** Where a text is shown, how much room there is, and what happens when it is longer. */
export const PLACES: Record<AdPlace, { label: string; short: string; max: number; hard: boolean }> = {
  whatsapp: { label: 'WhatsApp message', short: 'WhatsApp', max: 1024, hard: true },
  meta_title: { label: 'Facebook and Instagram, headline', short: 'Facebook, headline', max: 40, hard: false },
  meta_text: { label: 'Facebook and Instagram, text', short: 'Facebook, text', max: 125, hard: false },
  google_title: { label: 'Google, headline', short: 'Google, headline', max: 30, hard: true },
  google_text: { label: 'Google, text', short: 'Google, text', max: 90, hard: true },
};
export const AD_LANGUAGES = { en: 'English', gu: 'Gujarati', hi: 'Hindi' } as const;
export type AdLanguage = keyof typeof AD_LANGUAGES;

const digit = (d: string) => String(d.charCodeAt(0) >= 0x0ae6 ? d.charCodeAt(0) - 0x0ae6 : d.charCodeAt(0) - 0x0966);
/** Single spaces, small letters, digits as digits. # stands where a sentence or a part of a page ends, so that no phrase is read across it. */
export const adNorm = (text: string): string =>
  ` ${text.normalize('NFC').toLowerCase().replace(/[૦-૯०-९]/g, digit).replace(/[?!।]|[\n\r]+|\.(?=\s*($|[^\s\d]))/g, ' # ').replace(/\s+%/g, '%').replace(/[^\p{L}\p{N}\p{M}%#]+/gu, ' ').trim()} `;

/** The words of the list that stand in a text: what may not be said first, then in the order they are read. */
export function adCheck(text: string, words: AdWord[]): AdWord[] {
  const s = adNorm(text);
  return words.map((w) => ({ w, at: s.indexOf(` ${w.word} `) })).filter((x) => x.at >= 0).sort((a, b) => Number(b.w.stop) - Number(a.w.stop) || a.at - b.at || b.w.word.length - a.w.word.length).map((x) => x.w);
}
/** Every word a page says, its parts kept apart. */
export const pageWords = (title: string, blocks: unknown): string => {
  const out: string[] = [title]; const read = (v: unknown): void => { if (typeof v === 'string') out.push(v); else if (Array.isArray(v)) v.forEach(read); else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => (k === 'type' ? null : read(x))); };
  read(blocks); return out.join(' # ');
};
/** How many letters there are, as Google and Meta count them. */
export const letters = (text: string): number => [...text.trim()].length;
