/** How a time is said on every list: "Late by 2 h", "Due in 20 min", "By 4:30 pm", "Tomorrow, 10:30 am". The word and the time are kept apart so the word can be translated. */
export type Due = { tone: 'late' | 'soon' | 'ok'; word: string; time: string };

const MIN = 60_000; const HOUR = 60 * MIN; const DAY = 24 * HOUR; const IST = 330 * MIN;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayNo = (t: number) => Math.floor((t + IST) / DAY);

/** "20 min", "3 h", "2 days". One unit only: staff need the size, not the exact figure. */
export function span(ms: number): string {
  const a = Math.abs(ms);
  if (a < HOUR) return `${Math.max(1, Math.round(a / MIN))} min`;
  if (a < DAY) return `${Math.round(a / HOUR)} h`;
  const d = Math.floor(a / DAY);
  return d === 1 ? '1 day' : `${d} days`;
}

/** How long something takes, to the minute: "45 min", "2 h 15 min". `span` rounds, which is right for waiting and wrong for planning. */
export function lasts(minutes: number): string {
  const m = Math.max(0, Math.round(minutes)); const h = Math.floor(m / 60); const r = m % 60;
  return h === 0 ? `${r} min` : r === 0 ? `${h} h` : `${h} h ${r} min`;
}
/** A time limit in words people use: "24 h", "3 days". */
export const limit = (minutes: number): string => (minutes >= 2880 ? `${Math.round(minutes / 1440)} days` : lasts(minutes));

/** "4:30 pm" in India time. */
export function clock(iso: string | number): string {
  const d = new Date((typeof iso === 'number' ? iso : Date.parse(iso)) + IST);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** "28 Dec" in India time; a plain date ("2026-12-28") is taken as it is. The year is added when it is another one and the date is more than half a year away: around New Year "4 Jan" is clear. */
export function dayMonth(value: string, now = Date.now()): string {
  const t = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : Date.parse(value) + IST;
  const d = new Date(t);
  const year = d.getUTCFullYear();
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year === new Date(now + IST).getUTCFullYear() || Math.abs(t - now) < 183 * DAY ? '' : ` ${year}`}`;
}

/** The same with the year always there: for the first and last day of a contract, a card or a price list. */
export function dayYear(value: string): string {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : Date.parse(value) + IST);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Days from today to a plain date or a time, in India: 0 today, 1 tomorrow, -1 yesterday. */
export function daysFrom(value: string, now = Date.now()): number {
  const t = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) / DAY : dayNo(Date.parse(value));
  return Math.round(t - dayNo(now));
}

export function dueOf(iso: string | null | undefined, colour?: string | null, now = Date.now()): Due | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (t <= now) return { tone: 'late', word: 'Late by', time: span(now - t) };
  if (colour === 'amber' || t - now < 30 * MIN) return { tone: 'soon', word: 'Due in', time: span(t - now) };
  const d = dayNo(t) - dayNo(now);
  if (d === 0) return { tone: 'ok', word: 'By', time: clock(t) };
  if (d === 1) return { tone: 'ok', word: 'Tomorrow', time: clock(t) };
  return { tone: 'ok', word: 'On', time: dayMonth(iso, now) };
}

/**
 * The day a step is planned for, when only a day is known. Such a step is late from the midnight after that day, and that midnight is what the
 * database keeps: "late from 28 Dec, 0:00" means "due on 27 Dec".
 */
export function plannedDay(lateFrom: string | null | undefined): string | null {
  if (!lateFrom) return null;
  const t = new Date(lateFrom); if (Number.isNaN(t.getTime()) || t.getUTCHours() !== 18 || t.getUTCMinutes() !== 30) return null;
  return new Date(t.getTime() - 60 * MIN).toISOString();
}

/** A date said in words where that is clearer: "today", "tomorrow", "yesterday", else "28 Dec". */
export function dayWord(value: string | null | undefined, now = Date.now()): string {
  if (!value) return '';
  const d = daysFrom(value, now);
  return d === 0 ? 'today' : d === 1 ? 'tomorrow' : d === -1 ? 'yesterday' : dayMonth(value, now);
}
/** Today's date in India, as 2026-12-26, for a date box in the browser. */
export const todayHere = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** A day in words, as people say it: Today, Tomorrow, or the weekday with the date. */
export const dayName = (d: string) => { const n = daysFrom(d); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${dayMonth(d)}`; };
