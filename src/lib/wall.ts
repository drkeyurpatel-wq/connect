import type { Watch } from './watch';

/** The screens on the wall: what they get, the words they use, and how everything fits on a screen that nobody scrolls. Free of server code. */
export type WallKind = 'opd' | 'beds' | 'stays' | 'command' | 'event';
export type WallLang = 'en' | 'gu' | 'hi';
type Base = { place: Partial<Record<WallLang, string>>; languages: WallLang[]; name?: string; at: string; mark?: string };
export type Called = { t: number; i: string; at: string };
export type WallDoctor = { id: string; name: string; area?: string; area_gu?: string; area_hi?: string; room?: string; n: number; now?: Called[]; next?: { t: number; i: string }[] };
export type OpdWallData = Base & { kind: 'opd'; doctors: WallDoctor[]; missed: { t: number; i: string; name: string }[]; later: { name: string; room?: string; from: string }[] };
export type WallBed = { c: string; s: 'ready' | 'reserved' | 'occupied' | 'cleaning' | 'blocked' | 'maintenance'; i?: string; d?: number; home?: boolean; op?: string };
export type BedsWallData = Base & { kind: 'beds'; numbers: { ready: number; reserved: number; occupied: number; cleaning: number; out: number; home: number; coming: number | null }; wards: { name: string; beds: WallBed[] }[] };
export type WallStay = { c: string; i: string; dr?: string; d: number; of?: number; long?: boolean; home?: boolean; op?: { at: string; s: 'planned' | 'now' | 'done' }; critical?: boolean; late?: number; no_plan?: boolean };
export type StaysWallData = Base & { kind: 'stays'; numbers: { all: number; home: number; op: number; long: number; critical: number; no_plan: number }; wards: { name: string; rows: WallStay[] }[] };
type Count = { n: number; late: number };
export type WallHospital = { id: string; name: string; late: number; n: Record<string, Count | undefined>; undated: Count; first_call: number | null; opd_wait: number | null; beds: { total: number; taken: number; free: number; icu: number; icu_all: number }; theatre: { total: number; done: number; running: number; late: number }; /** Fit to go home and still here. */ fit: number; lost: number | null };
export type CommandWallData = Base & { kind: 'command'; stops: Record<string, Count | undefined>; lost: Record<string, number | null | undefined>; people: number; late: number; undated: number; free: number; icu: number | null; done: number; limits: Record<string, number> | null; hospitals: WallHospital[]; today: { code: string; name: string; n: number | null; usual: number | null }[] | null; watch: Watch[]; desks: { name: string; n: number; late: number }[] | null };
export type EventWallData = Base & { kind: 'event'; title: string; registered: number; came: number; today: number; hour: number };
export type WallData = OpdWallData | BedsWallData | StaysWallData | CommandWallData | EventWallData;

/** The number of a new screen, until somebody types it in Settings. */
export type Pairing = { token?: string; code: string; until: string };
export type WallAnswer = WallData | (Pairing & { kind?: undefined }) | { same: true; at: string } | { busy: true } | { gone: true };

export type ScreenRow = { id: string; name: string; kind: WallKind; centre_id: string | null; centre: string; languages: WallLang[]; doctor_ids: string[] | null; ward_ids: string[] | null; connected_at: string; by: string | null; seen_at: string | null; seen_from: string | null; only: string | null; programme_id: string | null };
export type ScreensData = { at: string; /** May set up a screen for all hospitals together. */ all: boolean; screens: ScreenRow[]; events: { id: string; name: string; centre_id: string }[]; hospitals: { id: string; name: string }[]; doctors: { id: string; name: string; centre_id: string }[]; wards: { id: string; name: string; centre_id: string }[] };

export const WALL_KINDS: { key: WallKind; title: string; text: string }[] = [
  { key: 'opd', title: 'Waiting room', text: 'Which token is called to which doctor and room, and who comes next. In the languages of the patients.' },
  { key: 'beds', title: 'Beds', text: 'Every bed: free, taken, being cleaned, kept, and who goes home today.' },
  { key: 'stays', title: 'In-patients', text: 'Every patient by bed: day of the stay, operation today, going home, and what is late.' },
  { key: 'command', title: 'Command centre', text: 'Where the patients of a hospital, or of all hospitals, are, what is off its limit, and who has it in hand. Numbers only.' },
  { key: 'event', title: 'Event', text: 'How many delegates have come, for the desk of an event.' },
];
export const WALL_LANGS: Record<WallLang, string> = { gu: 'ગુજરાતી', en: 'English', hi: 'हिन्दी' };

export type WallWords = { called: string; token: string; room: string; doctor: string; now: string; next: string; waiting: string; calm: string; calmText: string; nobody: string; missed: string; later: string; from: string; lost: string };
/** Read by the people who wait. Each screen shows one or two languages. */
export const WALL_WORDS: Record<WallLang, WallWords> = {
  en: { called: 'Now called', token: 'Token', room: 'Room', doctor: 'Doctor', now: 'Now', next: 'Next', waiting: 'Waiting', calm: 'Please take a seat', calmText: 'When it is your turn, your token number shows here.', nobody: 'Nobody is waiting now', missed: 'Called, but not here. Please come to the front desk', later: 'Later today', from: 'from', lost: 'No connection. Please ask at the front desk whose turn it is.' },
  gu: { called: 'હમણાં બોલાવ્યા', token: 'ટોકન', room: 'રૂમ', doctor: 'ડૉક્ટર', now: 'હમણાં', next: 'પછી', waiting: 'રાહ જુએ છે', calm: 'કૃપા કરીને બેસો', calmText: 'તમારો વારો આવે ત્યારે તમારો ટોકન નંબર અહીં દેખાશે.', nobody: 'હમણાં કોઈ રાહ જોતું નથી', missed: 'બોલાવ્યા ત્યારે હાજર ન હતા. ફ્રન્ટ ડેસ્ક પર આવો', later: 'આજે પછી', from: 'થી', lost: 'કનેક્શન નથી. કોનો વારો છે તે ફ્રન્ટ ડેસ્ક પર પૂછો.' },
  hi: { called: 'अभी बुलाया गया', token: 'टोकन', room: 'रूम', doctor: 'डॉक्टर', now: 'अभी', next: 'इसके बाद', waiting: 'इंतज़ार में', calm: 'कृपया बैठिए', calmText: 'आपकी बारी आने पर आपका टोकन नंबर यहाँ दिखेगा.', nobody: 'अभी कोई इंतज़ार में नहीं है', missed: 'बुलाने पर मौजूद नहीं थे. फ़्रंट डेस्क पर आइए', later: 'आज बाद में', from: 'से', lost: 'कनेक्शन नहीं है. किसकी बारी है, फ़्रंट डेस्क पर पूछिए.' },
};

export type BoardWords = Record<'beds' | 'stays' | 'free' | 'home' | 'cleaning' | 'kept' | 'taken' | 'out' | 'coming' | 'day' | 'inBed' | 'theatre' | 'inTheatre' | 'operated' | 'critical' | 'long' | 'noPlan' | 'late' | 'noBeds' | 'noStays' | 'lost' | 'report' | 'clean' | 'going', string>;
/** For the staff at a nursing station or in the command room. */
export const BOARD_WORDS: Record<WallLang, BoardWords> = {
  en: { beds: 'Beds', stays: 'In-patients', free: 'Free', home: 'Home today', cleaning: 'Being cleaned', kept: 'Kept', taken: 'Taken', out: 'Out of use', coming: 'Coming today', day: 'Day', inBed: 'In bed', theatre: 'Theatre', inTheatre: 'In theatre', operated: 'Operated', critical: 'Critical reports not seen', long: 'Longer than planned', noPlan: 'No plan today', late: 'late', noBeds: 'No beds are set up here yet', noStays: 'No patient is in bed', lost: 'No connection. This is how it was at', report: 'Report', clean: 'Cleaning', going: 'Home' },
  gu: { beds: 'બેડ', stays: 'દાખલ દર્દીઓ', free: 'ખાલી', home: 'આજે ઘરે', cleaning: 'સફાઈ ચાલુ', kept: 'રાખેલા', taken: 'ભરેલા', out: 'વપરાશમાં નથી', coming: 'આજે આવનારા', day: 'દિવસ', inBed: 'બેડમાં', theatre: 'ઓપરેશન', inTheatre: 'થિયેટરમાં', operated: 'ઓપરેશન થયું', critical: 'ગંભીર રિપોર્ટ જોવાના બાકી', long: 'ધાર્યા કરતાં લાંબું', noPlan: 'આજનો પ્લાન નથી', late: 'મોડા', noBeds: 'અહીં હજુ બેડ ઉમેર્યા નથી', noStays: 'કોઈ દર્દી દાખલ નથી', lost: 'કનેક્શન નથી. આ સ્થિતિ આ સમયની છે:', report: 'રિપોર્ટ', clean: 'સફાઈ', going: 'ઘરે' },
  hi: { beds: 'बेड', stays: 'भर्ती मरीज़', free: 'खाली', home: 'आज घर', cleaning: 'सफ़ाई चालू', kept: 'रखे हुए', taken: 'भरे हुए', out: 'उपयोग में नहीं', coming: 'आज आने वाले', day: 'दिन', inBed: 'बेड में', theatre: 'ऑपरेशन', inTheatre: 'थिएटर में', operated: 'ऑपरेशन हो गया', critical: 'गंभीर रिपोर्ट देखनी बाकी', long: 'उम्मीद से लंबा', noPlan: 'आज का प्लान नहीं', late: 'देर से', noBeds: 'यहाँ अभी बेड नहीं जोड़े गए', noStays: 'कोई मरीज़ भर्ती नहीं है', lost: 'कनेक्शन नहीं है. यह स्थिति इस समय की है:', report: 'रिपोर्ट', clean: 'सफ़ाई', going: 'घर' },
};

/**
 * One unit of the screen in pixels. A wide screen is 120 units wide and at least 67.5 high, an upright one 67.5 wide and at least 120 high: sizes
 * written in units look the same on a small TV, a large one and a tablet on a stand.
 */
export const unitOf = (w: number, h: number): number => (w >= h ? Math.min(w / 120, h / 67.5) : Math.min(w / 67.5, h / 120));

export type RowsPlan = { h: number; per: number; pages: number };
/** Rows of the same height on one page, as high as the room allows up to `max`; pages when they would fall below `min`. */
export function planRows(n: number, room: number, min: number, max: number): RowsPlan {
  if (n <= 0) return { h: max, per: 1, pages: 1 };
  const one = room / n; if (one >= min) return { h: Math.min(max, one), per: n, pages: 1 };
  const most = Math.max(1, Math.floor(room / min)); const pages = Math.ceil(n / most); const per = Math.ceil(n / pages);
  return { h: Math.min(max, room / per), per, pages };
}

/** A doctor where there is little room: "Dr N. Shah". */
export function shortDoctor(name: string): string { const p = name.replace(/^dr\.?\s+/i, '').trim().split(/\s+/).filter(Boolean); return p.length === 0 ? '' : `Dr ${p.length > 1 && /^[a-z]/i.test(p[0]) ? `${p[0][0]}. ${p.slice(1).join(' ')}` : p.join(' ')}`; }
/** First letters without dots, where there is little room: "G. C." becomes "GC". */
export const short = (initials: string): string => initials.replace(/[ .]/g, '');

const HEAD = 0.9; // The gap between two wards, in units.
export type BedPlan = { cols: number; h: number; /** The width of one tile. */ w: number; pages: number[][] };
/** How many beds stand in a row so that every ward fits on one page with tiles as large as possible. `sizes` = beds per ward. More pages only when the tiles would get too small to read. */
export function planBeds(sizes: number[], width: number, room: number, least = 3.5): BedPlan {
  const rowsOf = (cols: number, list: number[]) => list.reduce((n, x) => n + Math.max(1, Math.ceil(x / cols)), 0); const all = sizes.map((_, i) => i); let best: { cols: number; h: number; w: number; score: number } | null = null;
  for (let cols = 6; cols <= 20; cols += 1) {
    const w = (width - (cols - 1) * 0.5) / cols; if (w < 4.6) break;
    const h = Math.min(6.6, (room - (sizes.length - 1) * HEAD) / rowsOf(cols, sizes) - 0.5); const score = Math.min(w, h * 2);
    if (!best || score > best.score + 0.01) best = { cols, h, w, score };
  }
  if (best && best.h >= least) return { cols: best.cols, h: best.h, w: best.w, pages: [all] };
  // Too many beds for one page: wards go page by page, and a ward is never cut in two unless it fills a page alone.
  const cols = 14; const line = least + 0.9; const pages: number[][] = [[]]; let used = 0;
  sizes.forEach((x, i) => { const need = Math.max(1, Math.ceil(x / cols)) * line + HEAD; if (used > 0 && used + need > room + HEAD) { pages.push([]); used = 0; } pages[pages.length - 1].push(i); used += need; });
  return { cols, h: least + 0.4, w: (width - (cols - 1) * 0.5) / cols, pages };
}

export type Cell = { ward: string; n: number; more?: boolean } | { ward?: undefined; row: number; of: number };
/** The in-patients in columns that are read from top to bottom, a heading for every ward (again on top of the next column when a ward runs on), and pages when the columns do not hold everybody. */
export function planStays(wards: { name: string; rows: unknown[] }[], lines: number, columns: number): Cell[][][] {
  const cols: Cell[][] = [[]]; const last = () => cols[cols.length - 1];
  wards.forEach((w, of) => {
    if (w.rows.length === 0) return;
    if (last().length > 0 && last().length + 2 > lines) cols.push([]);
    last().push({ ward: w.name, n: w.rows.length });
    w.rows.forEach((_, row) => { if (last().length >= lines) { cols.push([]); last().push({ ward: w.name, n: w.rows.length, more: true }); } last().push({ row, of }); });
  });
  const pages: Cell[][][] = []; for (let i = 0; i < cols.length; i += columns) pages.push(cols.slice(i, i + columns));
  return pages;
}

export type Call = Called & { doctor: string; room?: string; key: string };
/** Everybody who is with a doctor now, the last one called first. */
export const callsOf = (d: OpdWallData): Call[] => d.doctors.flatMap((x) => (x.now ?? []).map((c) => ({ ...c, doctor: x.name, room: x.room, key: `${x.id}:${c.t}:${c.at}` }))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
/** Who was called since the screen last looked, the earlier one first. The first look calls nobody: those patients went in long ago. */
export const freshCalls = (seen: Set<string> | null, d: OpdWallData): Call[] => (seen ? callsOf(d).filter((c) => !seen.has(c.key)).reverse() : []);

/** "4 pm", "10:30 am" from "16:00". */
export const hourText = (hhmm: string): string => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`; };
/** How long a screen waits before it asks again, in seconds: a waiting room must know at once, a bed board within half a minute. */
export const askAgain = (d: WallData | null): number => (!d ? 5 : d.kind === 'opd' ? (d.doctors.length > 0 ? 5 : 20) : d.kind === 'command' ? 30 : d.kind === 'event' ? 10 : 20);
