import { parseCsv } from '@/lib/csv';
import { parseRupees } from '@/lib/format';

export type PackageRow = { row: number; procedure: string; speciality: string; centre: string; room_type: string; payer: string; amount_paise: string; stay_days: string; includes: string; excludes: string; note: string };

const HEADERS: Record<string, string> = {
  procedure: 'procedure', 'procedure name': 'procedure', package: 'procedure', speciality: 'speciality', specialty: 'speciality', department: 'speciality',
  centre: 'centre', center: 'centre', hospital: 'centre', 'room type': 'room_type', room: 'room_type', 'room category': 'room_type',
  'who pays': 'payer', payer: 'payer', 'payer type': 'payer', tariff: 'payer', price: 'price', amount: 'price', 'package price': 'price', rate: 'price',
  'stay days': 'stay_days', stay: 'stay_days', los: 'stay_days', 'length of stay': 'stay_days', includes: 'includes', inclusions: 'includes',
  excludes: 'excludes', exclusions: 'excludes', note: 'note', notes: 'note', remarks: 'note',
};
const NEED: [string, string][] = [['procedure', 'Procedure'], ['room_type', 'Room type'], ['payer', 'Who pays'], ['price', 'Price']];

/** Reads a price sheet saved as CSV. The first row names the columns; spelling and order are forgiving. */
export function readPackageSheet(text: string): { ok: true; rows: PackageRow[]; problems: { row: number; why: string }[] } | { ok: false; reason: string } {
  const grid = parseCsv(text.replace(/^\uFEFF/, '')).filter((r) => r.some((c) => c.trim()));
  if (grid.length < 2) return { ok: false, reason: 'The sheet has no rows under the heading row.' };
  const cols = grid[0].map((h) => HEADERS[h.trim().toLowerCase()] ?? null);
  for (const [key, label] of NEED) {
    if (!cols.includes(key)) return { ok: false, reason: `The heading row needs a column called "${label}".` };
  }
  const rows: PackageRow[] = []; const problems: { row: number; why: string }[] = [];
  grid.slice(1).forEach((cells, i) => {
    const rowNo = i + 2;
    const get = (k: string) => { const j = cols.indexOf(k); return j >= 0 ? (cells[j] ?? '').trim() : ''; };
    const paise = parseRupees(get('price'));
    if (paise === null || paise <= 0) { problems.push({ row: rowNo, why: 'the price is not a number of rupees' }); return; }
    const stay = get('stay_days');
    if (stay && !/^\d{1,3}$/.test(stay)) { problems.push({ row: rowNo, why: 'stay days is not a whole number' }); return; }
    rows.push({ row: rowNo, procedure: get('procedure'), speciality: get('speciality'), centre: get('centre'), room_type: get('room_type'), payer: get('payer'),
      amount_paise: String(paise), stay_days: stay, includes: get('includes'), excludes: get('excludes'), note: get('note') });
  });
  return { ok: true, rows, problems };
}
