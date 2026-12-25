/**
 * What the button on a piece of work says, and where it goes. Kinds of work are set in Settings; this file only knows which screen
 * records each kind. A kind it does not know opens on the general page /do, so a new kind always has a working button.
 */
export type Work = { task_id: string; code: string; subject_type: string | null; subject_id: string | null; person_id: string | null };
export type Tick = 'done' | 'seen' | 'bed' | 'ward';
export type WorkAction = { verb: string; href: string; tick?: undefined } | { verb: string; href?: undefined; tick: Tick };

/** Calls to a patient. They open on one page with the number, what to say and large answers, one patient after another. */
export const CALLS = [
  'LEAD_FIRST_CONTACT', 'LEAD_RETRY', 'LEAD_CALLBACK', 'MISSED_CALLBACK', 'APPT_CONFIRM', 'NO_SHOW_CALLBACK', 'VISIT_BOOK', 'TEST_CALL', 'TEST_TELL', 'CASE_FOLLOW_UP', 'ADMIT_MISSED', 'SURGERY_REDATE',
  'INSURANCE_TELL', 'PREOP_CALL', 'DAYCARE_CONFIRM', 'DAYCARE_MISSED', 'HC_CONFIRM', 'HC_REPEAT', 'FOLLOWUP', 'FOLLOWUP_UNREACHED',
] as const;
const isCall = (code: string) => (CALLS as readonly string[]).includes(code);

/** Work that is finished with one tap: there is nothing to record except that it was done. */
const TICKS: Record<string, { verb: string; tick: Tick }> = {
  HUDDLE_ACTION: { verb: 'Done', tick: 'done' }, PRACTICE_CALL: { verb: 'Done', tick: 'done' }, PRACTICE_VISIT: { verb: 'Done', tick: 'done' },
  CRITICAL_RESULT: { verb: 'Doctor told', tick: 'done' }, FOLLOWUP_CONCERN: { verb: 'Doctor told', tick: 'done' }, DESK_ANSWER: { verb: 'Seen', tick: 'seen' },
  BED_CLEAN: { verb: 'Bed is ready', tick: 'bed' }, WARD_ACCEPT: { verb: 'Received', tick: 'ward' },
};

/** Work that has its own screen: the word on the button, and the address with the id in place of {id} or {person}. */
const SCREENS: Record<string, [verb: string, href: string]> = {
  EXIT_PLAN: ['Plan', '/opd/{id}'], OPD_ADVICE_MISSING: ['Fill in', '/opd/{id}'], OPD_INVESTIGATION_CHECK: ['Open', '/opd/{id}'],
  DIAGNOSTIC_ORDER: ['Open', '/diagnostics?find={id}'], HC_REPORT: ['Open', '/health-checks/{id}'],
  CASE_ESTIMATE: ['Open', '/cases/{id}'], DISCOUNT_DECIDE: ['Decide', '/cases/{id}'], CHECKLIST_ITEM: ['Open', '/cases/checklist/{id}'],
  CASHLESS_SEND: ['Open', '/cashless/{id}'], CASHLESS_CHASE: ['Open', '/cashless/{id}'], CASHLESS_QUERY: ['Open', '/cashless/{id}'],
  ADMIT_TO_BED: ['Give a bed', '/admissions'],
  DISCHARGE_STEP: ['Open', '/discharge/step/{id}'], FAMILY_DAILY: ['Send', '/inpatients/{id}?tab=family#family'], CROSS_CONSULT: ['Open', '/inpatients/consult/{id}'],
  COMPLAINT_CLOSE: ['Open', '/complaints/{id}'], SERVICE_REQUEST: ['Open', '/requests/{id}'], SERVICE_RECOVERY: ['Open', '/surveys/recovery/{id}'], REVIEW_LOW: ['Reply', '/marketing/reviews/{id}'],
  GRIEVANCE_ACK: ['Open', '/grievances/{id}'], GRIEVANCE_RESOLVE_CRITICAL: ['Open', '/grievances/{id}'], GRIEVANCE_RESOLVE_MAJOR: ['Open', '/grievances/{id}'], GRIEVANCE_RESOLVE_MINOR: ['Open', '/grievances/{id}'], GRIEVANCE_REVIEW: ['Open', '/grievances/{id}'],
  SO_ASSIGN: ['Open', '/opinions/{id}'], SO_OPINION: ['Open', '/opinions/{id}'], SO_SHARE: ['Open', '/opinions/{id}'],
  HOMECARE_ACCEPT: ['Open', '/home-care/{id}'], HOMECARE_VISIT: ['Open', '/home-care'], HOMECARE_CALL: ['Open', '/home-care/{id}'],
  LOYALTY_RENEW: ['Open', '/loyalty/{id}'], CONTRACT_RENEW: ['Open', '/network/accounts/{id}'], LAUNCH_STEP: ['Open', '/launches/step/{id}'], WA_REPLY: ['Reply', '/inbox/{id}'],
  NO_OWNER: ['Open', '/people/{person}'], READMISSION_REVIEW: ['Open', '/do/{task}'],
  DESK_ASK: ['Answer', '/do/{task}'], TEST_SEE: ['See report', '/do/{task}'],
};

/** Every kind of work this file has a button for, for the test that checks none is missing. */
export const KNOWN = [...CALLS, ...Object.keys(TICKS), ...Object.keys(SCREENS)];

export function actionFor(w: Work): WorkAction {
  if (w.code === 'SURGERY_REDATE' && w.subject_type === 'ot_booking' && w.subject_id) return { verb: 'Fix the time', href: `/ot/${w.subject_id}` };
  if (isCall(w.code)) return { verb: 'Call', href: `/do/${w.task_id}` };
  const t = TICKS[w.code];
  if (t) return t.tick === 'done' || w.subject_id ? { verb: t.verb, tick: t.tick } : { verb: 'Open', href: `/do/${w.task_id}` };
  const s = SCREENS[w.code];
  if (!s) return { verb: 'Open', href: `/do/${w.task_id}` };
  const [verb, href] = s;
  if ((href.includes('{id}') && !w.subject_id) || (href.includes('{person}') && !w.person_id)) return { verb: 'Open', href: `/do/${w.task_id}` };
  return { verb, href: href.replace('{id}', w.subject_id ?? '').replace('{person}', w.person_id ?? '').replace('{task}', w.task_id) };
}

/** The picture on a ticket when the patient has no bed and no token. */
export function iconFor(code: string): string {
  if (isCall(code)) return 'calls';
  if (/^(TEST|DIAGNOSTIC|HC_|CRITICAL|OPD_INVESTIGATION)/.test(code)) return 'tests';
  if (/^CASHLESS/.test(code)) return 'insurance';
  if (/^(CASE|CHECKLIST|DISCOUNT|SURGERY)/.test(code)) return 'surgery';
  if (/^(EXIT|OPD|SO_)/.test(code)) return 'opd';
  if (/^(ADMIT|WARD|BED|FAMILY|CROSS)/.test(code)) return 'beds';
  if (/^DISCHARGE/.test(code)) return 'discharge';
  if (/^(GRIEVANCE|COMPLAINT|SERVICE|REVIEW)/.test(code)) return 'complaints';
  if (/^(HOMECARE|FOLLOWUP|READMISSION)/.test(code)) return 'followups';
  if (/^(DESK|WA_)/.test(code)) return 'inbox';
  if (code === 'NO_OWNER') return 'slipping';
  return 'work';
}

/** The small counts above a desk's list. Each opens the list it counts. */
export const NUMBERS: Record<string, { label: string; href: string }> = {
  not_called: { label: 'enquiries not called yet', href: '/leads' }, tomorrow_unconfirmed: { label: 'coming tomorrow, not confirmed', href: '/appointments?day=tomorrow' },
  opd_waiting: { label: 'waiting in OPD', href: '/opd' }, coming_today: { label: 'still to come today', href: '/opd?tab=coming' }, tests_not_done: { label: 'with an advised test not done', href: '/diagnostics?tab=not_done' },
  tests_to_do: { label: 'tests to do', href: '/diagnostics?tab=todo' }, reports_awaited: { label: 'reports awaited', href: '/diagnostics?tab=waiting' },
  in_bed: { label: 'patients in bed', href: '/inpatients' }, going_home: { label: 'going home', href: '/discharge' }, beds_free: { label: 'beds free', href: '/beds' }, admissions_today: { label: 'to be admitted today', href: '/admissions' },
  surgery_open: { label: 'surgery patients open', href: '/cases' }, surgery_soon: { label: 'due in the next 2 days', href: '/cases?tab=dated' },
  ins_with_us: { label: 'to send or answer', href: '/cashless' }, ins_with_them: { label: 'waiting for the insurer', href: '/cashless?tab=them' },
  ot_to_book: { label: 'operations to book', href: '/ot#to-book' }, ins_to_start: { label: 'insurance requests to start', href: '/cashless#to-start' }, ot_today: { label: 'operations today', href: '/ot' }, ot_now: { label: 'in theatre now', href: '/ot' }, slipped: { label: 'not followed up', href: '/slipping' },
};

/** What an open thing on a patient's line is called. */
export const KIND: Record<string, string> = {
  lead: 'Enquiry', appointment: 'Appointment', daycare: 'Day-care session', health_check: 'Health check', missed_visit: 'Did not come', missed_daycare: 'Missed day-care', unreached: 'Could not be reached', redate: 'Operation cancelled',
  problem: 'Problem after going home', opd: 'In OPD', opinion: 'Second opinion', order: 'Test', case: 'Surgery or admission advised', insurance: 'Insurance', stay: 'In bed', cross_consult: 'Another doctor’s opinion',
  theatre: 'Operation', home: 'Going home', followup: 'Follow-up call', review: 'Come back to the doctor', referral: 'See another doctor', homecare: 'Home care',
};

const LIST: Record<string, string> = {
  lead: '/leads/{id}', appointment: '/appointments/{id}', daycare: '/daycare/{id}', health_check: '/health-checks/{id}', opd: '/opd/{id}', opinion: '/opinions/{id}', order: '/diagnostics?find={id}',
  case: '/cases/{id}', insurance: '/cashless/{id}', stay: '/inpatients/{id}', theatre: '/ot/{id}', home: '/discharge/{id}', followup: '/followups/{id}', homecare: '/home-care/{id}',
};
/** The screen of an open thing, or null when the patient's page is the place for it. */
export const kindHref = (kind: string, id: string): string | null => (LIST[kind] ? LIST[kind].replace('{id}', id) : null);

/** Reads the parts of a list from the address bar. Anything unknown shows the first part. */
export const tabOf = (t?: string): 'now' | 'later' | 'up' => (t === 'later' || t === 'up' ? t : 'now');
export const showOf = (s?: string): 'now' | 'late' | 'later' => (s === 'late' || s === 'later' ? s : 'now');
