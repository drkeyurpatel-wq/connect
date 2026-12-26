export type Words = Record<string, string>;

/** A number, an amount, a time or a date inside a label. It stays as it is; the words around it are looked up with # in its place. */
const NUMBER = /₹?\d+(?:[.,:]\d+)*(?:\s?(?:am|pm|L|Cr)\b|%)?(?:\s(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b(?:\s\d{4}\b)?)?/g;
/** Day words and lengths of time, which are translated also where names and notes stay as they are: "today", "2 h 10 min", "Wed 30 Dec". */
export const TIME_WORD = /^\s*(?:[Tt]oday|[Tt]omorrow|[Yy]esterday|\d+ (?:min|h|days?)(?: \d+ min)?|(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs)?|Fri|Sat(?:ur)?|Sun)(?:day)?,? \d{1,2} [A-Z][a-z]{2})\s*$/;
const own = (words: Words, key: string): string | undefined => (Object.prototype.hasOwnProperty.call(words, key) ? words[key] : undefined);
const look = (words: Words, key: string): string | undefined => own(words, key) ?? own(words, key.replace(/'/g, '’')) ?? own(words, key.replace(/’/g, "'"));

/** Labels that hold a name or a detail: "Chase * for an answer". Compared with a text only when the text itself is not in the list. */
type Shape = { re: RegExp; marks: string[]; to: string };
const shapes = new WeakMap<Words, Shape[]>();
function shapesOf(words: Words): Shape[] {
  let have = shapes.get(words);
  if (!have) {
    const safe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    have = Object.keys(words).filter((k) => k.includes('*')).sort((a, b) => b.length - a.length).map((k) => {
      const last = k.lastIndexOf('*'); let at = 0;
      const re = k.split(/([*#])/).map((p) => { const here = at; at += p.length; return p === '*' ? (here === last ? '(.+)' : '(.+?)') : p === '#' ? `(${NUMBER.source})` : safe(p); }).join('');
      return { re: new RegExp(`^${re}$`), marks: k.match(/[*#]/g) ?? [], to: words[k] ?? k };
    });
    shapes.set(words, have);
  }
  return have;
}
/** Puts the numbers (#) and names (*) back; "#2" and "*2" stand for the second one of its kind. */
function fill(to: string, numbers: string[], names: string[] = []): string {
  let n = 0; let s = 0;
  return to.replace(/([#*])(\d?)/g, (_m, mark: string, at: string) => (mark === '#' ? numbers[at ? Number(at) - 1 : n++] : names[at ? Number(at) - 1 : s++]) ?? '');
}

function find(core: string, words: Words, deep: number): string | undefined {
  const whole = look(words, core); if (whole) return whole;
  if (/\d/.test(core)) {
    const numbers: string[] = []; const key = core.replace(NUMBER, (n) => { numbers.push(n); return '#'; });
    const found = /\p{L}/u.test(key) ? look(words, key) : undefined; if (found) return fill(found, numbers);
  }
  if (deep === 0) return undefined;
  const part = (s: string) => find(s, words, deep - 1) ?? s;
  for (const { re, marks, to } of shapesOf(words)) { const m = re.exec(core); if (m) return fill(to, marks.flatMap((k, i) => (k === '#' ? [m[i + 1] ?? ''] : [])), marks.flatMap((k, i) => (k === '*' ? [part(m[i + 1] ?? '')] : []))); }
  // "‹ Calls", "· Care Plus": a sign in front of a label.
  const sign = /^([‹›←→·•+]\s*)(\S.*)$/.exec(core); if (sign) { const rest = find(sign[2]!, words, deep - 1); return rest ? `${sign[1]}${rest}` : undefined; }
  // "2 free consults a year · up to 4 family members": each piece is a label of its own.
  if (core.includes(' · ')) { const pieces = core.split(' · '); const turned = pieces.map((x) => find(x, words, deep - 1)); if (turned.some(Boolean)) return turned.map((x, i) => x ?? pieces[i]).join(' · '); }
  // "Tell the patient the result: CRP and ESR": the label before the colon, then the detail as it is.
  const at = core.indexOf(': '); const head = at > 2 ? find(core.slice(0, at), words, 0) : undefined;
  return head ? `${head}: ${part(core.slice(at + 2))}` : undefined;
}

/**
 * A label in another language, or null when it is not in the word list. Only a whole label counts, never a part of it, with these exceptions:
 * numbers ("3 days left" is found under "# days left"), a name inside a fixed sentence ("Chase * for an answer"), a detail after a colon,
 * and pieces with a dot between them.
 * The translation may put its numbers or names in another order with #1, #2 and *1, *2.
 */
export function inWords(text: string, words: Words): string | null {
  const core = text.trim().replace(/\s+/g, ' '); if (core.length < 2 || core.length > 400) return null;
  const to = find(core, words, 2);
  return to ? text.replace(/^(\s*)[\s\S]*?(\s*)$/, (_m, a: string, b: string) => `${a}${to}${b}`) : null;
}
