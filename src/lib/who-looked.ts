import { formatRupees } from './format';

/** The log in plain words: who opened, changed or downloaded what. Kept free of server code, so that it can be tested. */
export type Change = { f: string; from?: string; to?: string; hidden?: boolean };
export type LogRow = { at: string; who?: string; who_id?: string; by_link?: boolean; action: 'read' | 'create' | 'update' | 'export' | 'sign_in'; what: string; people?: number; centre?: string; person?: { id: string; name: string; h1: string }; changes?: Change[]; locked?: string;
  /** Whose account was changed; and for a sign-in: the address, the browser, the first time on this device, and a sign-in that did not come from the sign-in page. */
  about?: string; from?: string; agent?: string; first?: boolean; past?: boolean };
export type LogPage = { at: string; from: string; to: string; before: string | null; person: { id: string; name: string; h1: string } | null; rows: LogRow[] };

export const LOOKED = [['all', 'Everything'], ['read', 'Opened'], ['change', 'Changed'], ['download', 'Downloaded'], ['sign_in', 'Signed in']] as const;
export const VERB: Record<LogRow['action'], string> = { read: 'Opened', create: 'Added', update: 'Changed', export: 'Downloaded', sign_in: 'Signed in' };

const WHAT: Record<string, string> = {
  person: 'patient record', patient_aside: 'patient beside a list', patient_search: 'patient search', check_in_desk: 'check-in desk', check_in_person: 'patient at the check-in desk', behind_a_number: 'list behind a number', command: 'command centre', morning_brief: 'daily brief',
  queue_side: 'patient beside a list', who_looked: 'this log', my_day: 'my day', my_work: 'my work', opd: 'OPD', opd_flow: 'OPD list', opd_visit: 'OPD visit', order_status: 'state of a test', care_order: 'test', tests: 'tests', ot_booking: 'operation', ot_plan: 'theatre plan', theatre_day: 'theatre day', bed_board: 'bed board', bed_keep: 'bed to keep',
  beds_next_days: 'beds of the next days', admission: 'stay', stay_page: 'stay', stay_links: 'links of a stay', admission_case: 'planned operation or admission', surgery_patient: 'planned operation or admission', surgery_patients: 'surgery patients', surgery_needs: 'surgery patients who need something',
  discharge_case: 'going home', discharge_step: 'step of going home', followup_task: 'follow-up', home_care_request: 'home care', home_care_visit: 'home visit', health_check: 'health check', health_day: 'health checks of a day', check_plan: 'day of a health check', daycare_session: 'day-care session',
  daycare_day: 'day-care of a day', daycare_plan: 'day-care plan', lead: 'enquiry', enquiry: 'enquiry', enquiries: 'enquiries', call: 'call', call_page: 'call', call_recording: 'recording of a call', booking: 'booking an appointment', appointment: 'appointment', appointments: 'appointments',
  coming_visit: 'visit that is coming', conversation: 'WhatsApp chat', whatsapp_message: 'WhatsApp message', estimate_version: 'estimate', estimate: 'estimate', insurance_request: 'insurance request', insurance_ask: 'insurance request', papers: 'papers', checklist_instance: 'papers', checklist_item: 'paper',
  patient_document: 'document', document_link: 'link to documents', grievance: 'grievance', complaint: 'complaint', survey_response: 'feedback', service_recovery: 'unhappy patient', second_opinion: 'second opinion', camp_screening: 'camp screening', campaign_patients: 'patients of a campaign',
  programme_registration: 'event registration', programme_attendance: 'event attendance', programme_session: 'event session', programme_certificate: 'certificate', loyalty_card: 'loyalty card', handover: 'shift handover', visitor_pass: 'visitor pass', visitor_scan: 'visitor at the gate',
  round_entry: 'bedside round', daily_plan: 'plan of the day', flag: 'flag', bed: 'bed', bed_assignment: 'bed of a patient', case_contact: 'talk with the family', staff: 'colleague', staff_role: 'role of a colleague', staff_lock: 'sign-in', staff_pin: 'PIN', staff_pin_link: 'PIN link for a colleague', referral: 'referral', teleconsult: 'video visit', emergency_coming: 'emergency on the way',
  tariff_package: 'package price', message_template: 'message text', kb_article: 'article', person_merge_log: 'two records joined', where_we_lose: 'where we lose patients', not_followed_up: 'patients nobody follows', hospital_now: 'the hospital now', ai_desk: 'AI desk', queue_mine: 'my work', queue_late: 'late work', queue_risk: 'patients at risk',
};
/** What was opened or changed. A word that is not on the list is shown as it is stored, without the lines between its parts. */
export function whatWord(what: string): string {
  if (WHAT[what]) return WHAT[what];
  if (what.startsWith('report:')) return `report ${what.slice(7).replace(/_/g, ' ')}`;
  if (what.startsWith('queue_')) return `${what.slice(6).replace(/_/g, ' ')} list`;
  return what.replace(/[_:]/g, ' ');
}

const FIELD: Record<string, string> = { slot_start: 'time', slot_end: 'end', status: 'state', full_name: 'name', auth_user_id: 'sign-in', dob: 'date of birth', deleted_at: 'taken off', active: 'in use', payer_type: 'who pays', owner_staff_id: 'who has it', consultant_id: 'doctor', planned_admission_on: 'admission date', closed_at: 'closed', died_on: 'died on' };
export const fieldWord = (f: string): string => FIELD[f] ?? f.replace(/_(id|at|on|paise)$/, '').replace(/_/g, ' ');

const day = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(iso));
const time = (iso: string) => new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(new Date(iso));
/** A stored value as people write it. */
export function valueWord(f: string, v: string | undefined): string {
  if (v === undefined || v === '') return 'empty';
  if (/_paise$/.test(f) && /^-?\d+$/.test(v)) return formatRupees(Number(v));
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return `${day(v)}, ${time(v)}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return day(`${v}T12:00:00Z`);
  if (v === 'true') return 'yes'; if (v === 'false') return 'no';
  return /^[a-z]+(_[a-z]+)+$/.test(v) ? v.replace(/_/g, ' ') : v;
}
/** "state: booked → arrived", or only the name of the field when the value is not for the reader. */
export const changeWord = (c: Change): string => (c.hidden ? fieldWord(c.f) : `${fieldWord(c.f)}: ${valueWord(c.f, c.from)} → ${valueWord(c.f, c.to)}`);
