import { parseCsv } from '@/lib/csv';
import { normaliseMobile } from '@/lib/format';

/** One lead read from an uploaded sheet, ready for crm.lead_import. */
export type ImportRow = {
  row_no: number; full_name: string; mobile: string; city?: string; centre?: string; speciality?: string; concern?: string;
  source_text?: string; created_on?: string; stage_text?: string; owner_text?: string;
};
export type ImportProblem = { row: number; why: string };
export type ImportRead = { ok: true; rows: ImportRow[]; problems: ImportProblem[]; columnsUsed: string[]; columnsIgnored: string[] } | { ok: false; reason: string };

// Column headings we understand, in small letters with spaces and underscores removed. LeadSquared's export names are included.
const COLUMNS: Record<string, keyof ImportRow | 'first_name' | 'last_name'> = {
  name: 'full_name', fullname: 'full_name', patientname: 'full_name', leadname: 'full_name',
  firstname: 'first_name', lastname: 'last_name',
  mobile: 'mobile', mobilenumber: 'mobile', phone: 'mobile', phonenumber: 'mobile', contactnumber: 'mobile', mobileno: 'mobile', phoneno: 'mobile',
  city: 'city', mxcity: 'city', town: 'city',
  centre: 'centre', center: 'centre', branch: 'centre', hospital: 'centre', mxcentre: 'centre', mxcenter: 'centre', mxbranch: 'centre', preferredcentre: 'centre',
  speciality: 'speciality', specialty: 'speciality', department: 'speciality', mxspeciality: 'speciality', mxspecialty: 'speciality', mxdepartment: 'speciality',
  concern: 'concern', notes: 'concern', note: 'concern', remarks: 'concern', message: 'concern', enquiry: 'concern', mxconcern: 'concern',
  source: 'source_text', leadsource: 'source_text', sourcecampaign: 'source_text',
  createdon: 'created_on', createddate: 'created_on', createdat: 'created_on', date: 'created_on',
  stage: 'stage_text', leadstage: 'stage_text', prospectstage: 'stage_text',
  owner: 'owner_text', leadowner: 'owner_text', owneridname: 'owner_text', ownername: 'owner_text',
};

const key = (heading: string) => heading.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Tries the date forms a LeadSquared or Excel export uses; times are taken as India time. Returns an ISO instant or nothing. */
export function readSheetDate(value: string): string | undefined {
  const v = value.trim();
  if (!v) return undefined;
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  let parts: string[] | null = m ? [m[1], m[2], m[3], m[4] ?? '00', m[5] ?? '00', m[6] ?? '00'] : null;
  if (!parts) {
    m = v.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?/i);
    if (m) {
      let hour = Number(m[4] ?? 0);
      if (m[7]) hour = (hour % 12) + (m[7].toLowerCase() === 'pm' ? 12 : 0);
      parts = [m[3], m[2].padStart(2, '0'), m[1].padStart(2, '0'), String(hour).padStart(2, '0'), m[5] ?? '00', m[6] ?? '00'];
    }
  }
  if (!parts) return undefined;
  const d = new Date(`${parts[0]}-${parts[1]}-${parts[2]}T${parts[3]}:${parts[4]}:${parts[5]}+05:30`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/** Reads an uploaded CSV of leads. Rows without a usable name or mobile number are listed as problems, not sent on. */
export function readLeadSheet(text: string): ImportRead {
  const table = parseCsv(text);
  if (table.length < 2) return { ok: false, reason: 'The file has no rows under the headings.' };
  const headings = table[0].map((h) => h.trim());
  const fields = headings.map((h) => COLUMNS[key(h)]);
  const has = (f: string) => fields.includes(f as never);
  if (!has('mobile')) return { ok: false, reason: 'The file needs a column for the mobile number, headed Mobile or Phone.' };
  if (!has('full_name') && !has('first_name')) return { ok: false, reason: 'The file needs a column for the name, headed Name (or First Name and Last Name).' };
  if (table.length - 1 > 5000) return { ok: false, reason: 'A file can hold up to 5,000 people. Split it and upload each part.' };

  const rows: ImportRow[] = [];
  const problems: ImportProblem[] = [];
  const seen = new Set<string>();
  for (let i = 1; i < table.length; i++) {
    const got: Record<string, string> = {};
    table[i].forEach((cell, c) => { const f = fields[c]; if (f && cell.trim() && !got[f]) got[f] = cell.trim(); });
    const rowNo = i + 1;
    const name = (got.full_name ?? [got.first_name, got.last_name].filter(Boolean).join(' ')).trim();
    const mobile = normaliseMobile(got.mobile);
    if (name.length < 2) { problems.push({ row: rowNo, why: 'No name' }); continue; }
    if (!mobile) { problems.push({ row: rowNo, why: 'The mobile number is missing or not 10 digits' }); continue; }
    const twin = `${mobile}|${name.toLowerCase()}`;
    if (seen.has(twin)) { problems.push({ row: rowNo, why: 'Same name and mobile as an earlier row in this file' }); continue; }
    seen.add(twin);
    rows.push({
      row_no: rowNo, full_name: name.slice(0, 120), mobile,
      city: got.city?.slice(0, 80), centre: got.centre?.slice(0, 80), speciality: got.speciality?.slice(0, 80), concern: got.concern?.slice(0, 300),
      source_text: got.source_text?.slice(0, 120), created_on: got.created_on ? readSheetDate(got.created_on) : undefined,
      stage_text: got.stage_text?.slice(0, 80), owner_text: got.owner_text?.slice(0, 80),
    });
  }
  return {
    ok: true, rows, problems,
    columnsUsed: headings.filter((_, c) => fields[c]),
    columnsIgnored: headings.filter((h, c) => !fields[c] && h),
  };
}
