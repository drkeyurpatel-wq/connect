/**
 * The line every patient travels, in the words of the screens. The database works out where a patient stands (crm.line_row); this file
 * only says what a stop and a stage are called, where the list of a stop lives, and which columns it shows.
 */
export type StopKey = 'enquiry' | 'appointment' | 'opd' | 'tests' | 'surgery' | 'insurance' | 'bed' | 'theatre' | 'home' | 'followup';
export type ListKey = StopKey | 'arrivals' | 'mine' | 'late' | 'risk';
export type ColKey = 'risk' | 'ticket' | 'patient' | 'what' | 'where' | 'next' | 'when' | 'since' | 'due' | 'payer' | 'value';
type Stage = { code: string; label: string };
export type StopDef<K extends string = StopKey> = { key: K; label: string; title: string; none: string; /** How a patient comes onto this list, for an empty one. */ from: string; href: string; icon: string; stages: Stage[]; cols: ColKey[]; when?: string };

export const STOPS: StopDef[] = [
  { key: 'enquiry', label: 'Enquiries', title: 'Enquiries', none: 'No open enquiry here.', from: 'An enquiry comes here from a call, the website, an advertisement or a camp.', href: '/leads', icon: 'leads', cols: ['risk', 'patient', 'what', 'where', 'next', 'due', 'since'],
    stages: [{ code: 'new', label: 'Not called yet' }, { code: 'trying', label: 'No answer yet' }, { code: 'spoke', label: 'Spoke, not booked' }, { code: 'later', label: 'Call back later' }] },
  { key: 'appointment', label: 'Appointments', title: 'Appointments', none: 'No appointment here.', from: 'Every visit that is booked stands here until the patient has come.', href: '/appointments', icon: 'appointments', when: 'Time', cols: ['patient', 'what', 'when', 'where', 'next', 'due', 'risk'],
    stages: [{ code: 'booked', label: 'Not confirmed' }, { code: 'confirmed', label: 'Confirmed' }, { code: 'not_here', label: 'Not here yet' }, { code: 'missed', label: 'Did not come' }] },
  { key: 'opd', label: 'OPD', title: 'OPD today', none: 'Nobody is in OPD.', from: 'Patients come here when the front desk checks them in.', href: '/opd', icon: 'opd', when: 'Came at', cols: ['ticket', 'patient', 'what', 'where', 'since', 'next', 'due'],
    stages: [{ code: 'waiting', label: 'Waiting' }, { code: 'with_doctor', label: 'With the doctor' }, { code: 'advice', label: 'Advice not written' }, { code: 'leaving', label: 'Before leaving' }, { code: 'old', label: 'Not closed' }, { code: 'opinion', label: 'Second opinion' }] },
  { key: 'tests', label: 'Tests', title: 'Tests advised', none: 'No open test here.', from: 'Every test a doctor advises comes here, and stays until the patient knows the result.', href: '/diagnostics', icon: 'tests', when: 'Planned', cols: ['risk', 'patient', 'what', 'where', 'when', 'next', 'due'],
    stages: [{ code: 'no_plan', label: 'No plan yet' }, { code: 'planned', label: 'Planned' }, { code: 'to_do', label: 'To do now' }, { code: 'report', label: 'Report awaited' }, { code: 'doctor', label: 'Doctor to see' }, { code: 'tell', label: 'Tell the patient' }] },
  { key: 'surgery', label: 'Surgery', title: 'Surgery and admission', none: 'No patient here.', from: 'Everyone who is advised an operation or admission comes here.', href: '/cases', icon: 'surgery', when: 'Date', cols: ['risk', 'patient', 'what', 'where', 'next', 'due', 'value'],
    stages: [{ code: 'advised', label: 'Cost not told' }, { code: 'told', label: 'Cost told' }, { code: 'dated', label: 'Date fixed' }, { code: 'ready', label: 'Ready to come in' }, { code: 'missed', label: 'Did not come in' }] },
  { key: 'insurance', label: 'Insurance', title: 'Insurance approvals', none: 'No open request here.', from: 'A request is started from the page of the patient who is to be admitted.', href: '/cashless', icon: 'insurance', when: 'Admission', cols: ['risk', 'patient', 'payer', 'where', 'since', 'next', 'due', 'value'],
    stages: [{ code: 'to_send', label: 'To send' }, { code: 'sent', label: 'With the insurer' }, { code: 'query', label: 'Insurer asks' }] },
  { key: 'bed', label: 'In bed', title: 'Patients in bed', none: 'Nobody here.', from: 'Patients come here when they arrive to be admitted.', href: '/inpatients', icon: 'ward', when: 'Goes home', cols: ['ticket', 'patient', 'what', 'where', 'since', 'when', 'next'],
    stages: [{ code: 'coming', label: 'Emergency coming' }, { code: 'arrived', label: 'Arrived, no bed' }, { code: 'to_ward', label: 'On the way to the ward' }, { code: 'in_ward', label: 'In bed' }, { code: 'chair', label: 'In day-care' }, { code: 'asked', label: 'Another doctor asked' }] },
  { key: 'theatre', label: 'Theatre', title: 'Theatre', none: 'No operation here.', from: 'An operation comes here when a theatre is booked for it.', href: '/ot', icon: 'theatre', when: 'Starts', cols: ['when', 'patient', 'what', 'where', 'next', 'due', 'risk'],
    stages: [{ code: 'booked', label: 'Booked' }, { code: 'in_theatre', label: 'In theatre' }, { code: 'redate', label: 'Needs a new date' }] },
  { key: 'home', label: 'Going home', title: 'Going home', none: 'Nobody is going home.', from: 'Patients come here when the day to go home is planned.', href: '/discharge', icon: 'discharge', when: 'Planned', cols: ['ticket', 'patient', 'what', 'where', 'since', 'next', 'due'],
    stages: [{ code: 'planned', label: 'Goes home soon' }, { code: 'going', label: 'Steps under way' }, { code: 'ready', label: 'Ready to leave' }] },
  { key: 'followup', label: 'Recovery', title: 'Recovery at home', none: 'Nothing is due.', from: 'Everyone who went home comes here: the call of the next day, then the visits and tests that follow.', href: '/followups', icon: 'followups', when: 'Due on', cols: ['risk', 'patient', 'what', 'where', 'when', 'next', 'due'],
    stages: [{ code: 'problem', label: 'Has a problem' }, { code: 'unreached', label: 'Not reached' }, { code: 'call', label: 'Call' }, { code: 'visit', label: 'Visit' }, { code: 'homecare', label: 'Care at home' }] },
];
/** A list that takes patients from two stops: those who are to come in, and those who are here and have no bed yet. */
export const ARRIVALS: StopDef<'arrivals'> = { key: 'arrivals', label: 'Coming in', title: 'Coming in', none: 'Nobody is coming in today or in the next two days.', from: 'Patients come here when their day of admission is fixed, and in an emergency.', href: '/admissions', icon: 'arrivals', when: 'Expected', cols: ['patient', 'what', 'where', 'when', 'payer', 'next', 'due'],
  stages: [{ code: 'coming', label: 'Emergency coming' }, { code: 'arrived', label: 'Arrived, no bed' }, { code: 'to_ward', label: 'On the way to the ward' }, { code: 'ready', label: 'Papers ready' }, { code: 'dated', label: 'Papers open' }, { code: 'missed', label: 'Did not come in' }] };
export const stopOf = (key: string | null | undefined): StopDef<string> | undefined => (key === 'arrivals' ? ARRIVALS : STOPS.find((s) => s.key === key));
export const placeOnLine = (key: string) => STOPS.findIndex((s) => s.key === key);
export const stageLabel = (stop: string, stage: string): string => stopOf(stop)?.stages.find((s) => s.code === stage)?.label ?? stopOf(stop)?.label ?? 'Other work';

/** Where a patient is at this moment. */
export type Here = { place: 'opd' | 'bed' | 'chair' | 'check'; spot?: string; doctor?: string; since?: string };
export type QueueRow = {
  id: string; pid: string | null; name: string | null; h1: string | null; age: number | null; sex: string | null; lang: string | null; centre_id: string; centre: string; what: string | null; doctor: string | null; stop: string; stage: string; state: string | null; state_on: string | null;
  plan_on: string | null; at: string | null; since: string | null; ticket: string | null; task: string | null; code: string | null; title: string | null; type: string | null; subject_type: string | null; subject_id: string | null; desk: string | null; staff: string | null; due: string | null; late: boolean; late_from: string | null;
  nobody: boolean; tries: number; payer_type: string | null; payer: string | null; value: number | null; risk: number; why: string | null; last: string | null; up_from: string | null;
  kind?: string; /** How many steps the desk has for this patient, and which. */ steps?: number; tasks?: string[] | null; /** The patient is in the hospital now, and this list would not say so by itself. */ here?: Here | null;
};
export type Facet = { id: string; name?: string; n: number };
export type QueueData = {
  total: number; people: number; late: number; value: number | null; page: number; size: number; at: string; rows: QueueRow[];
  /** Patients of this desk whom somebody has to speak to and who are in the hospital now. */ here?: ({ id: string; pid: string; name: string } & Here)[] | null;
  views: Record<string, number>; stages: Record<string, { n: number; late: number; value: number | null; days: number | null }>;
  facets: { doctors: Facet[]; payers: Facet[]; staff: Facet[]; specialities: Facet[] } | null;
};
export type QueueParams = { view: string; stage: string; q: string; doctor: string; payer: string; staff: string; speciality: string; /** Days since anybody spoke to the patient. */ quiet: string; /** today, tomorrow, week or past. */ day: string; sort: string; up: boolean; page: number };
export const NO_FILTER: QueueParams = { view: '', stage: '', q: '', doctor: '', payer: '', staff: '', speciality: '', quiet: '', day: '', sort: '', up: false, page: 0 };
const KEYS = ['view', 'stage', 'q', 'doctor', 'payer', 'staff', 'speciality', 'quiet', 'day', 'sort'] as const;

/** Reads the list's settings from an address. Anything odd is left out; the database checks the rest. */
export function readParams(get: (k: string) => string | null | undefined): QueueParams {
  const p = { ...NO_FILTER };
  for (const k of KEYS) { const v = get(k); if (v && v.length <= 80) p[k] = v; }
  if (!/^\d{1,3}$/.test(p.quiet)) p.quiet = ''; if (!['today', 'tomorrow', 'week', 'past'].includes(p.day)) p.day = '';
  p.up = get('up') === '1'; const n = Number(get('page') ?? 0); p.page = Number.isInteger(n) && n > 0 && n < 1000 ? n : 0;
  return p;
}
export function writeParams(p: QueueParams, extra: Record<string, string | null | undefined> = {}): string {
  const u = new URLSearchParams();
  for (const k of KEYS) if (p[k]) u.set(k, p[k]);
  if (p.up) u.set('up', '1'); if (p.page) u.set('page', String(p.page));
  for (const [k, v] of Object.entries(extra)) if (v) u.set(k, v);
  const s = u.toString(); return s ? `?${s}` : '';
}
/** What has to be done with a patient who has no open task, where the state alone does not say it. */
export const HINT: Record<string, string> = { 'appointment.booked': 'Confirm the day before', 'appointment.confirmed': 'Check in when they come', 'appointment.not_here': 'Call, or mark that they did not come', 'bed.in_ward': 'Doctor writes the plan for today' };
/** The first sort of a list: by who needs us first, or by the clock where the day has an order of its own. */
export const firstSort = (list: ListKey): { sort: string; up: boolean } => (list === 'theatre' || list === 'appointment' ? { sort: 'plan', up: true } : list === 'arrivals' ? { sort: 'flow', up: true } : list === 'opd' ? { sort: 'since', up: true } : { sort: 'ai', up: false });
/** Which column a heading sorts by, and whether its first press goes up. */
export const SORT_OF: Partial<Record<ColKey, { key: string; up: boolean }>> = { risk: { key: 'risk', up: false }, patient: { key: 'name', up: true }, where: { key: 'stage', up: true }, when: { key: 'plan', up: true }, since: { key: 'since', up: true }, due: { key: 'due', up: true }, value: { key: 'value', up: false } };

export const PAYER: Record<string, string> = { cash: 'Self-pay', insurance: 'Insurance', corporate: 'Company', pmjay: 'PMJAY', other_scheme: 'Government scheme' };
/** Hospitals are all "Health1 …"; on a dense screen the place alone is enough. */
export const place = (name: string | null | undefined) => (name ?? '').replace(/^Health1\s+/i, '');
/** "(demo)" marks made-up people in the lists of settings; on the work screens it would only be noise. */
export const plain = (name: string | null | undefined) => (name ?? '').replace(/\s*\(demo\)/gi, '');
export const sexAge = (age: number | null | undefined, sex: string | null | undefined) => [age ?? null, sex === 'male' ? 'M' : sex === 'female' ? 'F' : null].filter((x) => x !== null).join(' ');

/** "1 calls not answered" reads as "1 call not answered". The rules in Settings are written for many. */
export const singular = (text: string) => text.replace(/\b(1) (call|day|hour|minute|visit|time|paper|patient)s\b/g, '$1 $2');
