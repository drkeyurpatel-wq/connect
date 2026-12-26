/** The morning brief: the names to talk about before the round, as crm.brief gives them. */
export type Who = { pid: string | null; name: string; h1?: string | null; age?: number | null; sex?: string | null };
export type Missing = { total: number; open: number; late: number; first: { name: string; desk: string | null; late: boolean }[] };
export type Hold = { code: 'step' | 'insurer' | 'insurer_asks' | 'insurer_send' | 'report' | 'test' | 'opinion' | 'operation'; text?: string | null; desk?: string | null; since?: string | null; on?: string | null };
export type BriefEvent = Who & { id: string; kind: string; code: string; at: string | null; extra: string | null; what: string | null; doctor: string | null };
export type BriefTheatre = Who & { id: string; at: string; room: string; status: string; emergency: boolean; what: string | null; doctor: string | null; miss: Missing | null };
export type BriefComing = Who & { id: string; on: string; what: string | null; doctor: string | null; payer: string | null; bed: string | null; room: string | null; here: boolean; miss: Missing };
export type BriefStay = Who & { id: string; home: boolean; bed: string | null; ward: string | null; what: string | null; doctor: string | null; day: number; planned: number | null; expected: string | null; leaving: boolean; fit: string | null; steps: { done: number; total: number } | null; hold: Hold | null; plan: string | null };
export type BriefComplaint = Who & { id: string; ref: string; severity: string; category: string; detail: string | null; at: string; due: string | null; with: string | null };
export type BriefHospital = { id: string; name: string; events: number; emergencies: number; theatre: number; coming: number; not_ready: number; going: number; long: number; complaints: number; complaints_late: number; work: number };
export type Brief = {
  day: string; one: boolean; hospitals: BriefHospital[]; events: BriefEvent[] | null; theatre: BriefTheatre[] | null; coming: BriefComing[] | null; stays: BriefStay[] | null; complaints: BriefComplaint[] | null;
  work: { id: string | null; desk: string | null; n: number; oldest: string | null }[];
};

/** What happened since yesterday, in the words a head uses. */
export const EVENT: Record<string, { label: string; tone?: 'bad' | 'warn' }> = {
  died: { label: 'Died' }, critical: { label: 'Critical report not seen', tone: 'bad' }, icu: { label: 'Moved to intensive care', tone: 'bad' }, came_back: { label: 'Came back within 30 days', tone: 'warn' },
  against: { label: 'Left against advice', tone: 'warn' }, referred: { label: 'Sent to another hospital', tone: 'warn' }, off: { label: 'Operation did not happen', tone: 'warn' }, emergency: { label: 'Emergency admission' },
};
/** What the extra word of an event means: the ward, the test or the reason. */
export function eventNote(e: Pick<BriefEvent, 'code' | 'extra'>): string | null {
  if (!e.extra) return e.code === 'off' ? 'No reason written' : null;
  return e.code === 'critical' ? `Report: ${e.extra}` : e.extra;
}

/** What holds a patient in bed, in one sentence, and whose turn it is. Nothing open means the doctor has to say what comes next. */
export function holdOf(h: Hold | null, stay: Pick<BriefStay, 'expected'>): { text: string; desk: string | null; clear: boolean } {
  if (!h) return { text: stay.expected ? 'Nothing is open: ask the doctor' : 'No day to go home written', desk: null, clear: false };
  const what = h.text ?? '';
  switch (h.code) {
    case 'step': return { text: what, desk: h.desk ?? null, clear: true };
    case 'insurer': return { text: 'The insurer has not answered', desk: null, clear: true };
    case 'insurer_asks': return { text: 'The insurer has a question', desk: null, clear: true };
    case 'insurer_send': return { text: 'Approval not asked yet', desk: null, clear: true };
    case 'report': return { text: `Report awaited: ${what}`, desk: null, clear: true };
    case 'test': return { text: `Not done yet: ${what}`, desk: null, clear: true };
    case 'opinion': return { text: what ? `Opinion awaited: ${what}` : 'Opinion awaited', desk: null, clear: true };
    case 'operation': return { text: 'Waits for the operation', desk: null, clear: true };
  }
}

/** Where an operation of today stands, by its clock. */
export function theatreState(t: Pick<BriefTheatre, 'status' | 'at'>, now: number): { label: string; tone?: 'good' | 'bad' } {
  if (t.status === 'out') return { label: 'Done' };
  if (['in_ot', 'anaesthesia', 'started', 'ended'].includes(t.status)) return { label: 'In theatre', tone: 'good' };
  const late = Math.round((now - Date.parse(t.at)) / 60_000);
  if (late > 15) return { label: 'Not started', tone: 'bad' };
  return t.status === 'sent_for' ? { label: 'Sent for', tone: 'good' } : { label: 'To come' };
}
