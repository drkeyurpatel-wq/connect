import { parseCsv } from '@/lib/csv';
import { readSheetDate } from './lead-import';

/** One call read from an uploaded call log, ready for crm.call_import. */
export type CallRow = {
  row_no: number; call_id: string; direction: 'in' | 'out'; status: 'answered' | 'missed' | 'not_answered' | 'failed';
  mobile?: string; dialled?: string; agent?: string; queue?: string; started_at: string; duration?: number; wait?: number;
};
export type CallRead =
  | { ok: true; rows: CallRow[]; problems: { row: number; why: string }[]; columnsIgnored: string[] }
  | { ok: false; reason: string };

// Headings we understand, small letters with spaces and punctuation removed. The exact DialShree export has not been
// seen yet (docs/call-centre-module.md, open items); these cover the usual names and are the one place to change.
const COLUMNS: Record<string, string> = {
  callid: 'call_id', uniqueid: 'call_id', id: 'call_id', leadid: 'call_id', recordingid: 'call_id',
  direction: 'direction', calltype: 'direction', type: 'direction',
  status: 'status', callstatus: 'status', disposition: 'status', dispo: 'status', result: 'status',
  phone: 'mobile', phonenumber: 'mobile', caller: 'mobile', callernumber: 'mobile', customernumber: 'mobile', mobile: 'mobile', cli: 'mobile', number: 'mobile', customer: 'mobile',
  did: 'dialled', didnumber: 'dialled', diallednumber: 'dialled', diallednumber2: 'dialled', called: 'dialled',
  agent: 'agent', user: 'agent', agentname: 'agent', agentid: 'agent', username: 'agent',
  queue: 'queue', campaign: 'queue', ingroup: 'queue', campaignid: 'queue',
  calldate: 'started_at', starttime: 'started_at', datetime: 'started_at', date: 'started_at', calltime: 'started_at', startdate: 'started_at',
  duration: 'duration', talktime: 'duration', lengthinsec: 'duration', talksec: 'duration', billsec: 'duration', durationsec: 'duration',
  waittime: 'wait', queueseconds: 'wait', waitsec: 'wait', holdtime: 'wait',
};
const key = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');

function readDirection(v: string | undefined): 'in' | 'out' | undefined {
  const s = (v ?? '').toLowerCase();
  if (/^(in|inbound|incoming|ib)/.test(s)) return 'in';
  if (/^(out|outbound|outgoing|ob|manual|auto|dial)/.test(s)) return 'out';
  return undefined;
}

function readStatus(v: string | undefined, direction: 'in' | 'out', duration: number | undefined): CallRow['status'] {
  const s = (v ?? '').toLowerCase();
  if (/(miss|abandon|drop|timeout|queue)/.test(s)) return direction === 'in' ? 'missed' : 'not_answered';
  if (/(no ?answer|not ?answer|busy|unanswer|ring|^na$|^b$|switch|unreach|cancel)/.test(s)) return direction === 'in' ? 'missed' : 'not_answered';
  if (/(fail|congest|invalid|error)/.test(s)) return 'failed';
  if (/(answer|connect|complete|success|talk|sale|^a$)/.test(s)) return 'answered';
  // No usable status word: a call with talk time was answered.
  if (duration && duration > 0) return 'answered';
  return direction === 'in' ? 'missed' : 'not_answered';
}

/** "95", "00:01:35" or "1:35" as seconds. */
function readSeconds(v: string | undefined): number | undefined {
  const s = (v ?? '').trim();
  if (!s) return undefined;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s));
  const parts = s.split(':').map(Number);
  if (parts.length >= 2 && parts.every((n) => Number.isFinite(n))) return parts.reduce((total, n) => total * 60 + n, 0);
  return undefined;
}

/** Reads an uploaded call log. Rows are returned oldest first, so a later call can close an earlier missed one. */
export function readCallSheet(text: string): CallRead {
  const table = parseCsv(text);
  if (table.length < 2) return { ok: false, reason: 'The file has no rows under the headings.' };
  const headings = table[0].map((h) => h.trim());
  const fields = headings.map((h) => COLUMNS[key(h)]);
  for (const [need, words] of [['started_at', 'the date and time of the call (Call Date or Start Time)'], ['mobile', 'the phone number (Phone or Caller)'], ['direction', 'the direction (Direction or Call Type)']] as const) {
    if (!fields.includes(need)) return { ok: false, reason: `The file needs a column for ${words}.` };
  }
  if (table.length - 1 > 20000) return { ok: false, reason: 'A file can hold up to 20,000 calls. Split it and upload each part.' };

  const rows: CallRow[] = [];
  const problems: { row: number; why: string }[] = [];
  const seen = new Set<string>();
  for (let i = 1; i < table.length; i++) {
    const got: Record<string, string> = {};
    table[i].forEach((cell, c) => { const f = fields[c]; if (f && cell.trim() && !got[f]) got[f] = cell.trim(); });
    const rowNo = i + 1;
    const direction = readDirection(got.direction);
    const started = got.started_at ? readSheetDate(got.started_at) : undefined;
    if (!direction) { problems.push({ row: rowNo, why: 'The direction is not inbound or outbound' }); continue; }
    if (!started) { problems.push({ row: rowNo, why: 'The date and time could not be read' }); continue; }
    const duration = readSeconds(got.duration);
    // With no call id in the file, the time, number and direction together stand for one.
    const callId = (got.call_id ?? `${started}|${got.mobile ?? ''}|${direction}`).slice(0, 120);
    if (seen.has(callId)) { problems.push({ row: rowNo, why: 'Same call as an earlier row in this file' }); continue; }
    seen.add(callId);
    rows.push({
      row_no: rowNo, call_id: callId, direction, status: readStatus(got.status, direction, duration), mobile: got.mobile?.slice(0, 30),
      dialled: got.dialled?.slice(0, 20), agent: got.agent?.slice(0, 80), queue: got.queue?.slice(0, 80), started_at: started, duration, wait: readSeconds(got.wait),
    });
  }
  rows.sort((a, b) => a.started_at.localeCompare(b.started_at));
  return { ok: true, rows, problems, columnsIgnored: headings.filter((h, c) => !fields[c] && h) };
}
