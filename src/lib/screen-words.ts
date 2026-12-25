export type Words = Record<string, string>;

/** A number, an amount, a time or a date inside a label. It stays as it is; the words around it are looked up with # in its place. */
const NUMBER = /₹?\d+(?:[.,:]\d+)*(?:\s?(?:am|pm|L|Cr)\b|%)?(?:\s(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b(?:\s\d{4}\b)?)?/g;
const own = (words: Words, key: string): string | undefined => (Object.prototype.hasOwnProperty.call(words, key) ? words[key] : undefined);
const look = (words: Words, key: string): string | undefined => own(words, key) ?? own(words, key.replace(/'/g, '’')) ?? own(words, key.replace(/’/g, "'"));

/**
 * A label in another language, or null when it is not in the word list. Only a whole label counts, never a part of it.
 * "3 days left" is found under "# days left"; the translation may put its numbers in another order with #1, #2.
 */
export function inWords(text: string, words: Words): string | null {
  const core = text.trim().replace(/\s+/g, ' '); if (core.length < 2 || core.length > 400) return null;
  let to = look(words, core);
  if (!to && /\d/.test(core)) {
    const numbers: string[] = []; const key = core.replace(NUMBER, (n) => { numbers.push(n); return '#'; });
    const found = /\p{L}/u.test(key) ? look(words, key) : undefined; let i = 0;
    if (found) to = found.replace(/#(\d?)/g, (_m, at: string) => numbers[at ? Number(at) - 1 : i++] ?? '');
  }
  return to ? text.replace(/^(\s*)[\s\S]*?(\s*)$/, (_m, a: string, b: string) => `${a}${to}${b}`) : null;
}
