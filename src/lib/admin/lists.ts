// The settings lists. Each entry describes one table that an admin can add to and change.
// Screens are drawn from these descriptions, so a new list needs no new screen.

import { TOPIC } from '../topics';

/** time, date and datetime are typed and shown in India time. */
export type FieldType = 'text' | 'code' | 'mobile' | 'phone' | 'number' | 'boolean' | 'select' | 'lookup' | 'time' | 'date' | 'datetime' | 'longtext' | 'template_code' | 'rupees' | 'days';

export type Field = {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  help?: string;
  options?: { value: string; label: string }[];
  /** For lookups: the list this field points to. Most are kept by their id, a few by their short code. */
  lookup?: { table: string; label: string; by?: 'code' };
  /** Shown as this when a lookup or select is left empty. */
  emptyLabel?: string;
  min?: number;
  max?: number;
  /** A number that may have up to two decimals. */
  decimals?: boolean;
  /** For selects whose stored value is a number. */
  asNumber?: boolean;
  /** What a new row starts with. */
  initial?: string;
};

export type ListDef = {
  key: string;
  title: string;
  intro: string;
  group: 'Hospital and beds' | 'Doctors and staff' | 'OPD and tests' | 'Surgery and stay' | 'After going home' | 'How work is passed on' | 'AI and targets' | 'Words and messages';
  table: string;
  permission: 'masters.manage' | 'staff.manage' | 'journey.manage';
  orderBy: string;
  /** Field names shown in the list, first one is the row title. */
  columns: string[];
  fields: Field[];
  /** The rows are part of how the app works: they can be changed, but none can be added. */
  noAdd?: boolean;
};

/** A short code is how the app recognises a row. It is made from the name, and never changes afterwards. */
export const isShortCode = (f: Field) => f.label === 'Short code';
export function codeFrom(name: string, type: FieldType): string {
  const plain = name.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const code = type === 'template_code' ? plain.toLowerCase().replace(/[0-9]/g, '').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 30) : plain.toUpperCase().slice(0, 40);
  return code.length >= 2 ? code : '';
}

const active: Field = { name: 'active', label: 'In use', type: 'boolean', help: 'Switch off to hide it from new entries. Old records keep it.' };
const order: Field = { name: 'display_order', label: 'Order in lists', type: 'number', min: 0, max: 9999, help: 'Smaller numbers come first.' };
const centre = (required = true): Field => ({
  name: 'centre_id', label: 'Centre', type: 'lookup', required, lookup: { table: 'centre', label: 'name' }, emptyLabel: 'All centres',
});
const role = (name: string, label: string, required = true): Field => ({ name, label, type: 'lookup', required, lookup: { table: 'role', label: 'name' } });

export const LISTS: ListDef[] = [
  {
    key: 'centres', title: 'Centres', group: 'Hospital and beds', table: 'centre', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Hospitals and wellness clinics.',
    columns: ['name', 'code', 'city', 'phone', 'name_gu', 'name_hi', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'code', label: 'Short code', type: 'code', required: true, help: 'Capital letters, for example SHILAJ.' },
      { name: 'city', label: 'City', type: 'text', required: true },
      { name: 'phone', label: 'Number patients call', type: 'phone', help: 'With the area code, for example 079 6190 0000. It stands on every page a patient opens from a link, and in the call scripts.' }, { name: 'emergency_phone', label: 'Number for emergencies', type: 'phone', help: 'Only when it is a different number.' },
      { name: 'name_gu', label: 'Place in Gujarati', type: 'text', help: 'For patients: શીલજ. The pages write Health1 in front.' }, { name: 'name_hi', label: 'Place in Hindi', type: 'text', help: 'For patients: शीलज.' },
      { name: 'kind', label: 'Kind', type: 'select', required: true, options: [{ value: 'hospital', label: 'Hospital' }, { value: 'wellness_clinic', label: 'Wellness clinic' }] },
      order, active,
    ],
  },
  {
    key: 'wards', title: 'Wards', group: 'Hospital and beds', table: 'ward', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Wards, ICUs, day care and emergency areas of each centre.',
    columns: ['name', 'centre_id', 'kind', 'floor', 'active'],
    fields: [
      centre(), { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'floor', label: 'Floor', type: 'text' },
      { name: 'kind', label: 'Kind', type: 'select', required: true, options: [{ value: 'ward', label: 'Ward' }, { value: 'icu', label: 'ICU' }, { value: 'day_care', label: 'Day care' }, { value: 'emergency', label: 'Emergency' }] },
      order, active,
    ],
  },
  {
    key: 'beds', title: 'Beds', group: 'Hospital and beds', table: 'bed', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Every bed, with its ward and room type.',
    columns: ['code', 'ward_id', 'centre_id', 'room_type', 'active'],
    fields: [
      centre(), { name: 'ward_id', label: 'Ward', type: 'lookup', required: true, lookup: { table: 'ward', label: 'name' } },
      { name: 'code', label: 'Bed number', type: 'code', required: true },
      { name: 'room_type', label: 'Room type', type: 'text', required: true, help: 'For example General, Twin sharing, Deluxe, ICU.' },
      order, active,
    ],
  },
  {
    key: 'theatres', title: 'Theatres and cath labs', group: 'Hospital and beds', table: 'theatre', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Operation theatres and cath labs.',
    columns: ['name', 'centre_id', 'kind', 'active'],
    fields: [
      centre(), { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'kind', label: 'Kind', type: 'select', required: true, options: [{ value: 'ot', label: 'Operation theatre' }, { value: 'cath_lab', label: 'Cath lab' }] },
      { name: 'opens_at', label: 'First operation of the day', type: 'time', required: true, initial: '08:00', help: 'The app offers free times from here.' }, { name: 'closes_at', label: 'Operations end by', type: 'time', required: true, initial: '20:00' }, order, active,
    ],
  },
  {
    key: 'daycare-chairs', title: 'Day-care chairs', group: 'Hospital and beds', table: 'daycare_chair', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Chairs and couches for chemotherapy, infusions, transfusions, dialysis and short procedures. Patients are booked onto them by time under Day-care.',
    columns: ['name', 'centre_id', 'kind', 'active'],
    fields: [
      centre(), { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'kind', label: 'Used for', type: 'select', required: true, options: [{ value: 'chemo', label: 'Chemotherapy' }, { value: 'infusion', label: 'Infusion' }, { value: 'transfusion', label: 'Blood transfusion' }, { value: 'dialysis', label: 'Dialysis' }, { value: 'procedure', label: 'Short procedure' }, { value: 'other', label: 'Other' }] },
      order, active,
    ],
  },
  {
    key: 'staff', title: 'Staff', group: 'Doctors and staff', table: 'staff', permission: 'staff.manage', orderBy: 'full_name',
    intro: 'Everyone who signs in: the role, the doctor and the PIN link of a person on one page.',
    columns: ['full_name', 'centre_id', 'mobile', 'active'],
    fields: [
      { name: 'full_name', label: 'Full name', type: 'text', required: true },
      { name: 'mobile', label: 'Mobile number', type: 'mobile', required: true, help: 'They sign in with this number.' },
      { ...centre(), label: 'Home centre' },
      { name: 'hrms_employee_id', label: 'HRMS employee number', type: 'text' },
      { name: 'telephony_agent_ref', label: 'Name in the telephony system', type: 'text', help: 'The agent name or id that DialShree shows for this person, so their calls are matched to them.' },
      { name: 'preferred_language', label: 'Screen language', type: 'select', required: true, options: [{ value: 'en', label: 'English' }, { value: 'gu', label: 'Gujarati' }, { value: 'hi', label: 'Hindi' }] },
      active,
    ],
  },
  {
    key: 'staff-roles', title: 'Roles given to staff', group: 'Doctors and staff', table: 'staff_role', permission: 'staff.manage', orderBy: 'created_at',
    intro: 'Which role each person holds, and at which centre. One person can hold several.',
    columns: ['staff_id', 'role_id', 'centre_id', 'active'],
    fields: [
      { name: 'staff_id', label: 'Staff member', type: 'lookup', required: true, lookup: { table: 'staff', label: 'full_name' } },
      role('role_id', 'Role'),
      { ...centre(false), help: 'Leave as "All centres" only for group roles.' },
      active,
    ],
  },
  {
    key: 'desk-hours', title: 'Working hours of the desks', group: 'Doctors and staff', table: 'desk_hours', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'When each desk works. Work given to a desk outside these hours waits for the next morning and is not counted as late. A desk that is not on this list works day and night.',
    columns: ['role_id', 'opens_at', 'closes_at', 'centre_id', 'active'],
    fields: [
      role('role_id', 'Desk'), { ...centre(false), help: 'Leave as All centres unless this centre has other hours.' },
      { name: 'opens_at', label: 'Opens at', type: 'time', required: true, initial: '08:00' }, { name: 'closes_at', label: 'Closes at', type: 'time', required: true, initial: '20:00' },
      order, active,
    ],
  },
  {
    key: 'consultants', title: 'Consultants', group: 'Doctors and staff', table: 'consultant', permission: 'masters.manage', orderBy: 'full_name',
    intro: 'Doctors, with their speciality and main centre.',
    columns: ['full_name', 'speciality_id', 'centre_id', 'active'],
    fields: [
      { name: 'full_name', label: 'Full name', type: 'text', required: true },
      { name: 'speciality_id', label: 'Speciality', type: 'lookup', required: true, lookup: { table: 'speciality', label: 'name' } },
      { ...centre(), label: 'Main centre' },
      { name: 'staff_id', label: 'Signs in as', type: 'lookup', lookup: { table: 'staff', label: 'full_name' }, emptyLabel: 'Nobody yet', help: 'The person on the staff list who is this doctor. Without it the doctor signs in to an empty day.' },
      { name: 'registration_no', label: 'Medical council registration number', type: 'text' },
      { name: 'is_visiting', label: 'Visiting consultant', type: 'boolean' },
      order, active,
    ],
  },
  {
    key: 'opd-timings', title: 'OPD timings', group: 'Doctors and staff', table: 'consultant_session', permission: 'masters.manage', orderBy: 'weekday',
    intro: 'The days and hours each doctor sees patients at a centre. Appointment times are worked out from these.',
    columns: ['consultant_id', 'centre_id', 'weekday', 'start_time', 'end_time', 'room', 'active'],
    fields: [
      { name: 'consultant_id', label: 'Doctor', type: 'lookup', required: true, lookup: { table: 'consultant', label: 'full_name' } },
      centre(),
      { name: 'weekday', label: 'Day', type: 'select', required: true, asNumber: true, options: [{ value: '1', label: 'Monday' }, { value: '2', label: 'Tuesday' }, { value: '3', label: 'Wednesday' }, { value: '4', label: 'Thursday' }, { value: '5', label: 'Friday' }, { value: '6', label: 'Saturday' }, { value: '0', label: 'Sunday' }] },
      { name: 'start_time', label: 'From', type: 'time', required: true },
      { name: 'end_time', label: 'To', type: 'time', required: true },
      { name: 'room', label: 'Room or cabin', type: 'text', max: 20, help: 'As it is written on the door, for example 104 or B-2. It stands on the token and on the screen in the waiting room.' },
      { name: 'slot_minutes', label: 'Minutes per patient', type: 'number', required: true, min: 5, max: 240, initial: '15' },
      { name: 'capacity_per_slot', label: 'Patients per time', type: 'number', required: true, min: 1, max: 50, initial: '1', help: 'How many patients can be booked for the same time.' },
      { name: 'valid_from', label: 'Starts on', type: 'date', help: 'Leave empty if it already applies.' },
      { name: 'valid_to', label: 'Ends on', type: 'date', help: 'Leave empty if it has no end.' },
      active,
    ],
  },
  {
    key: 'doctor-away', title: 'Doctor not available', group: 'Doctors and staff', table: 'calendar_block', permission: 'masters.manage', orderBy: 'starts_at',
    intro: 'Leave, theatre time and other hours when a doctor takes no appointments.',
    columns: ['consultant_id', 'starts_at', 'ends_at', 'reason'],
    fields: [
      { name: 'consultant_id', label: 'Doctor', type: 'lookup', required: true, lookup: { table: 'consultant', label: 'full_name' } },
      { ...centre(false), help: 'Leave as All centres if the doctor is away everywhere.' },
      { name: 'starts_at', label: 'From', type: 'datetime', required: true },
      { name: 'ends_at', label: 'To', type: 'datetime', required: true },
      { name: 'reason', label: 'Reason', type: 'select', required: true, options: [{ value: 'leave', label: 'Leave' }, { value: 'ot', label: 'In theatre' }, { value: 'meeting', label: 'Meeting' }, { value: 'other', label: 'Other' }] },
      { name: 'note', label: 'Note', type: 'text' },
    ],
  },
  {
    key: 'teams', title: 'Teams', group: 'Doctors and staff', table: 'team', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Teams within a centre, such as Alpha and Bravo at Shilaj.',
    columns: ['name', 'centre_id', 'active'],
    fields: [centre(), { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true }, order, active],
  },
  {
    key: 'team-specialities', title: 'Specialities of each team', group: 'Doctors and staff', table: 'team_speciality', permission: 'masters.manage', orderBy: 'created_at',
    intro: 'Which team looks after which speciality. A speciality belongs to one team per centre.',
    columns: ['speciality_id', 'team_id', 'centre_id'],
    fields: [
      centre(),
      { name: 'team_id', label: 'Team', type: 'lookup', required: true, lookup: { table: 'team', label: 'name' } },
      { name: 'speciality_id', label: 'Speciality', type: 'lookup', required: true, lookup: { table: 'speciality', label: 'name' } },
    ],
  },
  {
    key: 'specialities', title: 'Specialities', group: 'Doctors and staff', table: 'speciality', permission: 'masters.manage', orderBy: 'name',
    intro: 'The list of specialities, the same for all centres.',
    columns: ['name', 'code', 'active'],
    fields: [{ name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true }, order, active],
  },
  {
    key: 'appointment-types', title: 'Kinds of appointment', group: 'OPD and tests', table: 'appointment_type', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'New visit, follow-up, health check and so on.',
    columns: ['name', 'code', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      order, active,
    ],
  },
  {
    key: 'visit-outcomes', title: 'What an OPD visit ends with', group: 'OPD and tests', table: 'visit_outcome', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'The choices offered when an OPD visit closes. One is always needed.',
    columns: ['name', 'code', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'needs_date', label: 'Ask for a date to come back', type: 'boolean' },
      { name: 'opens_admission_case', label: 'Starts an admission case', type: 'boolean', help: 'For admission, procedure or surgery advised.' },
      { name: 'makes_investigation_task', label: 'Make a task to check the tests were done', type: 'boolean' },
      order, active,
    ],
  },
  {
    key: 'flags', title: 'Flags on in-patients', group: 'Surgery and stay', table: 'flag_type', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Flags staff can raise on an admitted patient. The ones marked automatic are worked out by the system and cannot be raised by hand.',
    columns: ['name', 'code', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      order, active,
    ],
  },
  {
    key: 'theatre-reasons', title: 'Why theatre cases are late or cancelled', group: 'Surgery and stay', table: 'ot_reason', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Picked when a case goes into theatre more than 15 minutes late, or is cancelled.',
    columns: ['name', 'code', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      order, active,
    ],
  },
  {
    key: 'request-types', title: 'Service requests', group: 'Surgery and stay', table: 'service_request_type', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'What a patient, family member or nurse can ask for, which desk does it and how many minutes it may take.',
    columns: ['name', 'code', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'owner_role_id', label: 'Desk that does it', type: 'lookup', required: true, lookup: { table: 'role', label: 'name' } },
      { name: 'target_minutes', label: 'Minutes allowed', type: 'number', required: true },
      order, active,
    ],
  },
  {
    key: 'tests', title: 'Common tests', group: 'OPD and tests', table: 'test_item', permission: 'masters.manage', orderBy: 'name',
    intro: 'The tests offered as buttons when a doctor advises tests. A test with a speciality is shown only to doctors of that speciality.',
    columns: ['name', 'order_kind', 'speciality_id', 'fasting', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'order_kind', label: 'Kind of test', type: 'lookup', required: true, lookup: { table: 'order_kind', label: 'name', by: 'code' } },
      { name: 'speciality_id', label: 'Only for this speciality', type: 'lookup', lookup: { table: 'speciality', label: 'name' }, emptyLabel: 'All doctors' },
      { name: 'fasting', label: 'The patient must come fasting', type: 'boolean' },
      order, active,
    ],
  },
  {
    key: 'test-kinds', title: 'Kinds of test', group: 'OPD and tests', table: 'order_kind', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Which desk does each kind of test, what its button says, and how long the report may take.',
    columns: ['name', 'desk_role_id', 'default_minutes', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'template_code', required: true },
      role('desk_role_id', 'Desk that does it'),
      { name: 'taken_label', label: 'Button when it is done', type: 'text', required: true, help: 'For example "Sample taken" or "Scan done".' },
      { name: 'ready_label', label: 'Button when the report is there', type: 'text', required: true, initial: 'Report ready' },
      { name: 'default_minutes', label: 'Minutes until the report', type: 'number', required: true, min: 5, max: 2880, initial: '240' },
      order, active,
    ],
  },
  {
    key: 'no-reasons', title: 'Why a patient says no to a test or visit', group: 'OPD and tests', table: 'decline_reason', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'The reasons staff pick from when a patient does not want an advised test or a return visit.',
    columns: ['name', 'for_tests', 'for_visits', 'active'],
    fields: [
      { name: 'name', label: 'Reason', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'for_tests', label: 'For tests', type: 'boolean', initial: 'true' }, { name: 'for_visits', label: 'For return visits', type: 'boolean', initial: 'true' },
      order, active,
    ],
  },
  {
    key: 'test-times', title: 'Time allowed for tests', group: 'OPD and tests', table: 'order_target', permission: 'masters.manage', orderBy: 'order_kind',
    intro: 'Minutes allowed from ordering a test to its report, for lab and radiology, by how urgent it is.',
    columns: ['order_kind', 'urgency', 'target_minutes'],
    fields: [
      { name: 'order_kind', label: 'Kind', type: 'select', required: true, options: [{ value: 'lab', label: 'Lab' }, { value: 'radiology', label: 'Radiology' }] },
      { name: 'urgency', label: 'Urgency', type: 'select', required: true, options: [{ value: 'routine', label: 'Routine' }, { value: 'urgent', label: 'Urgent' }, { value: 'stat', label: 'At once' }] },
      { name: 'target_minutes', label: 'Minutes allowed', type: 'number', required: true },
      active,
    ],
  },
  {
    key: 'discharge-steps', title: 'Discharge steps', group: 'Surgery and stay', table: 'discharge_step_template', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'The steps of a discharge, the desk that does each and the minutes allowed. "Starts after" holds the short code of the step that must finish first.',
    columns: ['name', 'code', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'owner_role_id', label: 'Desk that does it', type: 'lookup', required: true, lookup: { table: 'role', label: 'name' } },
      { name: 'target_minutes', label: 'Minutes allowed', type: 'number', required: true },
      { name: 'payer_scope', label: 'For which patients', type: 'select', required: true, options: [{ value: 'all', label: 'All' }, { value: 'cash', label: 'Cash only' }, { value: 'cashless', label: 'Cashless only' }] },
      { name: 'after_code', label: 'Starts after (short code)', type: 'text' },
      order, active,
    ],
  },
  {
    key: 'discharge-times', title: 'Time allowed for a discharge', group: 'Surgery and stay', table: 'discharge_target', permission: 'masters.manage', orderBy: 'payer_group',
    intro: 'Minutes allowed from fit for discharge to leaving the gate.',
    columns: ['payer_group', 'target_minutes'],
    fields: [
      { name: 'payer_group', label: 'Patients', type: 'select', required: true, options: [{ value: 'cash', label: 'Cash' }, { value: 'cashless', label: 'Cashless' }] },
      { name: 'target_minutes', label: 'Minutes allowed', type: 'number', required: true },
      active,
    ],
  },
  {
    key: 'followup-plans', title: 'Follow-up plans', group: 'After going home', table: 'followup_plan_template', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Plans of calls and visits after discharge. A plan with a speciality is used for that speciality; the plan with none is used for everyone else.',
    columns: ['name', 'code', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'speciality_id', label: 'Speciality', type: 'lookup', lookup: { table: 'speciality', label: 'name' }, emptyLabel: 'All specialities' },
      order, active,
    ],
  },
  {
    key: 'followup-steps', title: 'Follow-up plan steps', group: 'After going home', table: 'followup_step_template', permission: 'masters.manage', orderBy: 'day_offset',
    intro: 'Each call or visit in a follow-up plan and the day after discharge it falls due.',
    columns: ['title', 'day_offset', 'active'],
    fields: [
      { name: 'followup_plan_template_id', label: 'Plan', type: 'lookup', required: true, lookup: { table: 'followup_plan_template', label: 'name' } },
      { name: 'title', label: 'What to do', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'day_offset', label: 'Days after discharge', type: 'number', required: true },
      { name: 'kind', label: 'Kind', type: 'select', required: true, options: [{ value: 'call', label: 'Call' }, { value: 'visit', label: 'Follow-up visit' }, { value: 'survey', label: 'Outcome and feedback call' }] },
      { name: 'owner_role_id', label: 'Desk that does it', type: 'lookup', required: true, lookup: { table: 'role', label: 'name' } },
      order, active,
    ],
  },
  {
    key: 'feedback-reasons', title: 'Reasons for a feedback score', group: 'After going home', table: 'survey_reason_tag', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'What a patient can say their score is about.',
    columns: ['name', 'code', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      order, active,
    ],
  },
  {
    key: 'review-links', title: 'Google review links', group: 'After going home', table: 'review_link', permission: 'masters.manage', orderBy: 'created_at',
    intro: 'The Google review link shown after feedback is taken. Add one per centre; add one for a doctor to use theirs instead.',
    columns: ['url', 'active'],
    fields: [
      { name: 'centre_id', label: 'Centre', type: 'lookup', required: true, lookup: { table: 'centre', label: 'name' } },
      { name: 'consultant_id', label: 'Doctor', type: 'lookup', lookup: { table: 'consultant', label: 'full_name' }, emptyLabel: 'Whole centre' },
      { name: 'url', label: 'Link (starts with https://)', type: 'text', required: true },
      active,
    ],
  },
  {
    key: 'recall-rules', title: 'Recall rules', group: 'After going home', table: 'recall_rule', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Call patients back so many days after a hospital stay or after their last OPD visit. Each match appears under Follow-ups for the desk named. A rule for one speciality takes the place of the general one. The rules for heart, cancer, bones, sugar and skin are drafts: the Medical Director decides on the days before they are switched on.',
    columns: ['name', 'days_after', 'active'],
    fields: [
      { name: 'name', label: 'What the desk sees', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'basis', label: 'Counted from', type: 'select', required: true, options: [{ value: 'discharge', label: 'The day they went home' }, { value: 'opd_visit', label: 'Their last OPD visit' }] },
      { name: 'days_after', label: 'Days after', type: 'number', required: true, min: 7, max: 3650, help: 'With the own rhythm below: at least this many days.' },
      { name: 'times', label: 'Times the patient’s own usual time', type: 'number', decimals: true, min: 1, max: 6, help: 'For patients who come regularly. 2 means: somebody who usually comes every 4 weeks is called after 8. Empty: the days above count for everybody.' },
      { name: 'speciality_id', label: 'Speciality', type: 'lookup', lookup: { table: 'speciality', label: 'name' }, emptyLabel: 'All specialities' },
      { name: 'owner_role_id', label: 'Desk that calls', type: 'lookup', required: true, lookup: { table: 'role', label: 'name' } },
      order, active,
    ],
  },
  {
    key: 'outcome-questionnaires', title: 'Outcome questionnaires', group: 'After going home', table: 'outcome_questionnaire', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Asked 90, 180 and 365 days after a patient of that speciality goes home. Each one appears under Follow-ups a week before it is due.',
    columns: ['name', 'days', 'active'],
    fields: [
      { name: 'name', label: 'Name the desk sees', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'speciality_id', label: 'For patients of', type: 'lookup', required: true, lookup: { table: 'speciality', label: 'name' } },
      { name: 'days', label: 'Days after going home', type: 'days', required: true, help: 'Separate with commas, for example 90, 180, 365. Each from 1 to 730.' },
      order, active,
    ],
  },
  {
    key: 'outcome-questions', title: 'Outcome questions', group: 'After going home', table: 'outcome_question', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'The questions of each questionnaire. The Medical Director should check the wording. Old answers keep their score when a question changes.',
    columns: ['label', 'kind', 'active'],
    fields: [
      { name: 'questionnaire_id', label: 'Questionnaire', type: 'lookup', required: true, lookup: { table: 'outcome_questionnaire', label: 'name' } },
      { name: 'label', label: 'The question, as it is asked', type: 'text', required: true },
      { name: 'patient_label', label: 'The question as the patient reads it on their phone', type: 'text', help: 'For example: How much pain do you have now? Empty: the wording above is shown.' },
      { name: 'patient_label_gu', label: 'Patient wording in Gujarati', type: 'text' },
      { name: 'patient_label_hi', label: 'Patient wording in Hindi', type: 'text' },
      { name: 'code', label: 'Short name (small letters)', type: 'text', required: true, help: 'For example: pain. Small letters, numbers and _ only.' },
      { name: 'kind', label: 'Answer', type: 'select', required: true, options: [{ value: 'scale', label: 'A number from 0 to 10' }, { value: 'yes_no', label: 'Yes or No' }] },
      { name: 'higher_is_better', label: 'A higher number, or Yes, is good news', type: 'boolean', help: 'Switch off for questions like pain, where a lower number is better.' },
      order, active,
    ],
  },
  {
    key: 'choice-reasons', title: 'Why patients chose Health1', group: 'OPD and tests', table: 'choice_reason', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Asked once when a patient walks in without an appointment.',
    columns: ['name', 'code', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      order, active,
    ],
  },
  {
    key: 'procedures', title: 'Procedures', group: 'Surgery and stay', table: 'procedure', permission: 'masters.manage', orderBy: 'name',
    intro: 'Procedures and surgeries that can be advised, with the usual length of stay.',
    columns: ['name', 'code', 'speciality_id', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'speciality_id', label: 'Speciality', type: 'lookup', lookup: { table: 'speciality', label: 'name' } },
      { name: 'expected_stay_days', label: 'Usual stay, in days', type: 'number', min: 0, max: 365 },
      order, active,
    ],
  },
  {
    key: 'package-prices', title: 'Package prices', group: 'Surgery and stay', table: 'tariff_package', permission: 'masters.manage', orderBy: 'name',
    intro: 'Package price of a procedure by centre, room type and who pays. Used to start an estimate.',
    columns: ['name', 'procedure_id', 'centre_id', 'room_type', 'amount_paise', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'procedure_id', label: 'Procedure', type: 'lookup', required: true, lookup: { table: 'procedure', label: 'name' } },
      centre(),
      { name: 'room_type', label: 'Room type', type: 'text', required: true },
      { name: 'payer_type', label: 'Who pays', type: 'select', required: true, options: [{ value: 'cash', label: 'Self-pay' }, { value: 'insurance', label: 'Insurance' }, { value: 'corporate', label: 'Corporate' }, { value: 'pmjay', label: 'PMJAY' }, { value: 'other_scheme', label: 'Other scheme' }] },
      { name: 'amount_paise', label: 'Price in rupees', type: 'rupees', required: true },
      active,
    ],
  },
  {
    key: 'launch-steps', title: 'Doctor launch steps', group: 'Doctors and staff', table: 'launch_step_template', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'The checklist used when a new doctor joins. Each step is due a number of days from the joining day (a minus number means before joining) and goes to one role. Changes apply to launches started from now on.',
    columns: ['label', 'offset_days', 'owner_role_id', 'active'],
    fields: [
      centre(false), { name: 'label', label: 'Step', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'help', label: 'What to do', type: 'text' },
      { name: 'offset_days', label: 'Days from joining (minus = before)', type: 'number', min: -60, max: 180, required: true },
      { name: 'owner_role_id', label: 'Done by', type: 'lookup', lookup: { table: 'role', label: 'name' }, required: true },
      { name: 'link_hint', label: 'Link to', type: 'select', options: [{ value: 'consultant', label: "The doctor's details" }, { value: 'landing', label: 'Landing pages' }, { value: 'campaign', label: 'New campaign' }, { value: 'network', label: 'Referring doctors' }, { value: 'camp', label: 'Health camps' }, { value: 'scorecard', label: 'The scorecard' }] },
      order, active,
    ],
  },
  {
    key: 'knowledge', title: 'Knowledge base', group: 'Words and messages', table: 'kb_article', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Short articles staff can look up: call scripts, answers to common patient questions, hospital rules, and how to do things in the app. In the text, a line starting with "Say:" shows as words to read out, and lines starting with "- " show as a list. Tick "Checked" once a team lead has read it.',
    columns: ['title', 'kind', 'desk', 'reviewed', 'active'],
    fields: [
      centre(false), { name: 'title', label: 'Title', type: 'text', required: true },
      { name: 'kind', label: 'Kind', type: 'select', required: true, options: [{ value: 'script', label: 'Call script' }, { value: 'answer', label: 'Answer for patients' }, { value: 'rule', label: 'Hospital rule' }, { value: 'howto', label: 'How to, in the app' }] },
      { name: 'desk', label: 'For', type: 'select', required: true, options: [{ value: 'any', label: 'Everyone' }, { value: 'call_centre', label: 'Call centre' }, { value: 'front_desk', label: 'Front desk' }, { value: 'ward', label: 'Ward' }, { value: 'insurance', label: 'Insurance desk' }, { value: 'followup', label: 'Follow-up desk' }] },
      { name: 'speciality_id', label: 'For enquiries of', type: 'lookup', lookup: { table: 'speciality', label: 'name' }, emptyLabel: 'Every speciality' },
      { name: 'situation', label: 'When to use it', type: 'text' },
      { name: 'body', label: 'Text', type: 'longtext', required: true },
      { name: 'reviewed', label: 'Checked by a team lead', type: 'boolean' }, order, active,
    ],
  },
  {
    key: 'visiting-hours', title: 'Visiting hours', group: 'Hospital and beds', table: 'visiting_hours', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'When visitors may come in, for wards and for ICUs, and how many may be at the bedside at once. Write times as 10:00-12:00, 17:00-20:00 (India time). A row with no centre applies to every centre without its own. Attendants may come and go at any time.',
    columns: ['ward_kind', 'slots', 'max_visitors', 'active'],
    fields: [
      centre(false), { name: 'ward_kind', label: 'For', type: 'select', required: true, options: [{ value: 'ward', label: 'Wards and rooms' }, { value: 'icu', label: 'ICU' }] },
      { name: 'slots', label: 'Visiting times', type: 'text', required: true }, { name: 'max_visitors', label: 'Visitors at the bedside at once', type: 'number', min: 1, max: 10, required: true }, order, active,
    ],
  },
  {
    key: 'health-plans', title: 'Health-check plans', group: 'OPD and tests', table: 'health_plan', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'The health-check packages the desk can book: price, the tests (one per line), the consultations included, and who it suits. A change applies to checks booked from now on.',
    columns: ['name', 'price_paise', 'for_gender', 'active'],
    fields: [
      centre(false), { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'price_paise', label: 'Price (₹)', type: 'rupees', required: true },
      { name: 'tests', label: 'Tests, one per line', type: 'longtext', required: true },
      { name: 'includes', label: 'Also included (consultations, diet advice…)', type: 'text' },
      { name: 'for_gender', label: 'For', type: 'select', required: true, options: [{ value: 'any', label: 'Everyone' }, { value: 'female', label: 'Women' }, { value: 'male', label: 'Men' }] },
      { name: 'min_age', label: 'From age (optional)', type: 'number', min: 0, max: 120 },
      { name: 'minutes', label: 'Takes about (minutes)', type: 'number', min: 30, max: 600, required: true },
      { name: 'fasting', label: 'Come fasting', type: 'boolean' }, order, active,
    ],
  },
  {
    key: 'education', title: 'Patient leaflets and videos', group: 'After going home', table: 'education_item', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'What staff can send to a patient on a link: a leaflet in plain words, or a video or web page. Write it in English, and in Gujarati and Hindi where you can. Tick "Checked by a doctor" once a doctor has read it.',
    columns: ['title', 'stage', 'kind', 'reviewed', 'active'],
    fields: [
      centre(false), { name: 'title', label: 'Title (English)', type: 'text', required: true }, { name: 'title_gu', label: 'Title (Gujarati)', type: 'text' }, { name: 'title_hi', label: 'Title (Hindi)', type: 'text' },
      { name: 'kind', label: 'Kind', type: 'select', required: true, options: [{ value: 'leaflet', label: 'Leaflet (text)' }, { value: 'video', label: 'Video (link)' }, { value: 'link', label: 'Web page (link)' }] },
      { name: 'stage', label: 'When it helps', type: 'select', required: true, options: [{ value: 'before_visit', label: 'Before the OPD visit' }, { value: 'before_surgery', label: 'Before an operation' }, { value: 'after_surgery', label: 'After an operation' }, { value: 'after_discharge', label: 'After going home' }, { value: 'general', label: 'Any time' }] },
      { name: 'speciality_id', label: 'For patients of', type: 'lookup', lookup: { table: 'speciality', label: 'name' }, emptyLabel: 'Every speciality' },
      { name: 'url', label: 'Link (videos and web pages)', type: 'text', help: 'The full address, starting with https://' },
      { name: 'body', label: 'Leaflet text (English)', type: 'longtext' }, { name: 'body_gu', label: 'Leaflet text (Gujarati)', type: 'longtext' }, { name: 'body_hi', label: 'Leaflet text (Hindi)', type: 'longtext' },
      { name: 'reviewed', label: 'Checked by a doctor', type: 'boolean' }, order, active,
    ],
  },
  {
    key: 'loyalty-tiers', title: 'Loyalty card tiers', group: 'After going home', table: 'loyalty_tier', permission: 'masters.manage', orderBy: 'rank',
    intro: 'What each loyalty card tier costs and gives. A card bought at one tier moves up by itself when the family spends the next tier\'s amount in 12 months. Changes apply to every card of that tier from now on.',
    columns: ['name', 'yearly_fee_paise', 'spend_level_paise', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'rank', label: 'Level (1 is the first tier)', type: 'number', required: true, min: 1, max: 9 },
      { name: 'yearly_fee_paise', label: 'Yearly fee', type: 'rupees', required: true },
      { name: 'spend_level_paise', label: 'Moves up at 12-month spend', type: 'rupees', help: 'A card moves up to this tier when the family spends this much at Health1 in 12 months. Leave empty if this tier can only be bought.' },
      { name: 'max_members', label: 'Family members on one card', type: 'number', required: true, min: 1, max: 20 },
      { name: 'opd_discount_pct', label: 'Discount on consults (%)', type: 'number', required: true, min: 0, max: 100 },
      { name: 'diagnostics_discount_pct', label: 'Discount on lab and radiology (%)', type: 'number', required: true, min: 0, max: 100 },
      { name: 'inpatient_discount_pct', label: 'Discount on hospital stays and packages (%)', type: 'number', required: true, min: 0, max: 100 },
      { name: 'pharmacy_discount_pct', label: 'Discount on medicines (%)', type: 'number', required: true, min: 0, max: 100 },
      { name: 'free_consults', label: 'Free consults a year', type: 'number', required: true, min: 0, max: 99 },
      { name: 'free_health_checks', label: 'Free health checks a year', type: 'number', required: true, min: 0, max: 99 },
      { name: 'points_per_100_rupees', label: 'Points earned per ₹100 paid', type: 'number', required: true, min: 0, max: 100 },
      { name: 'point_value_paise', label: 'What one point is worth (paise; 100 = ₹1)', type: 'number', required: true, min: 1, max: 10000 },
      { name: 'priority_opd', label: 'Priority in the OPD queue', type: 'boolean' },
      { name: 'helpline', label: 'Helpline number shown on the card', type: 'text' },
      { name: 'colour', label: 'Card colour', type: 'select', required: true, options: [{ value: 'teal', label: 'Teal' }, { value: 'blue', label: 'Blue' }, { value: 'gold', label: 'Gold' }, { value: 'slate', label: 'Grey' }, { value: 'rose', label: 'Rose' }] },
      order, active,
    ],
  },
  {
    key: 'payers', title: 'Payers', group: 'Surgery and stay', table: 'payer', permission: 'masters.manage', orderBy: 'display_order',
    intro: 'Who pays: self-pay, insurers, TPAs, corporates and schemes. "Kind" is what the payer is; "Type" is how the patient pays (a TPA counts as insurance).',
    columns: ['name', 'kind', 'payer_type', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'payer_type', label: 'Type', type: 'select', required: true, options: [{ value: 'cash', label: 'Self-pay' }, { value: 'insurance', label: 'Insurance' }, { value: 'corporate', label: 'Corporate' }, { value: 'pmjay', label: 'PMJAY' }, { value: 'other_scheme', label: 'Other scheme' }] },
      { name: 'kind', label: 'Kind', type: 'select', required: true, options: [{ value: 'insurer', label: 'Insurance company' }, { value: 'tpa', label: 'TPA' }, { value: 'scheme', label: 'Government scheme' }, { value: 'corporate', label: 'Corporate' }, { value: 'self', label: 'Self-pay' }] },
      order, active,
    ],
  },
  {
    key: 'target-times', title: 'Target times', group: 'How work is passed on', table: 'sla_policy', permission: 'journey.manage', orderBy: 'name',
    intro: 'How long a kind of work may take, and when it turns amber.',
    columns: ['name', 'target_minutes', 'warn_percent', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'target_minutes', label: 'Target time in minutes', type: 'number', required: true, min: 1, max: 525600 },
      { name: 'warn_percent', label: 'Turn amber at this % of the time', type: 'number', required: true, min: 1, max: 99, help: 'For example 75 means amber when three quarters of the time is used.' },
      order, active,
    ],
  },
  {
    key: 'escalation-levels', title: 'Who hears about late work', group: 'How work is passed on', table: 'sla_escalation_level', permission: 'journey.manage', orderBy: 'level',
    intro: 'Up to three levels for each target time: who is told, and how long after the time is missed.',
    columns: ['sla_policy_id', 'level', 'to_role_id', 'after_minutes', 'active'],
    fields: [
      { name: 'sla_policy_id', label: 'Target time', type: 'lookup', required: true, lookup: { table: 'sla_policy', label: 'name' } },
      { name: 'level', label: 'Level', type: 'select', required: true, asNumber: true, options: [{ value: '1', label: '1 (first)' }, { value: '2', label: '2' }, { value: '3', label: '3 (last)' }] },
      role('to_role_id', 'Goes to'),
      { name: 'after_minutes', label: 'Minutes after the target time is missed', type: 'number', required: true, min: 0, max: 525600, help: '0 means at once.' },
      active,
    ],
  },
  {
    key: 'days-to-wait', title: 'Days to wait before a patient is called', group: 'How work is passed on', table: 'loop_rule', permission: 'masters.manage', orderBy: 'display_order', noAdd: true,
    intro: 'How many days may pass before an advised test, a return visit or a surgery patient comes back on a desk\'s list.',
    columns: ['name', 'days'],
    fields: [{ name: 'name', label: 'Rule', type: 'text', required: true }, { name: 'days', label: 'Days', type: 'number', required: true, min: 0, max: 365 }],
  },
  {
    key: 'ai-rules', title: 'What the AI prepares', group: 'AI and targets', table: 'ai_rule', permission: 'masters.manage', orderBy: 'display_order', noAdd: true,
    intro: 'The steps the AI prepares for a person to approve, and after how long. Switch one off to stop it everywhere. An agent can be switched off for one hospital on the AI desk.',
    columns: ['name', 'what', 'wait_hours', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'what', label: 'When and what', type: 'text', required: true },
      { name: 'wait_hours', label: 'Hours to wait first', type: 'number', required: true, min: 0, max: 720, help: 'So that the desk can do it itself. 0 means at once.' },
      { name: 'min_risk', label: 'Only from this risk upwards', type: 'number', required: true, min: 0, max: 100, help: '0 means for everybody.' },
      { name: 'repeat_days', label: 'Days before it may be prepared again', type: 'number', required: true, min: 0, max: 90 }, order, active,
    ],
  },
  {
    key: 'patient-words', title: 'Words of patients', group: 'AI and targets', table: 'speciality_word', permission: 'masters.manage', orderBy: 'word',
    intro: 'When a patient calls or comes as an emergency, these words suggest the speciality. Some make the desk ask whether it is an emergency. Every night the app learns new words from enquiries and visits. A word that you add or change here stays the way you set it.',
    columns: ['word', 'speciality_id', 'urgent', 'active'],
    fields: [
      { name: 'word', label: 'Word', type: 'text', required: true, help: 'One word or a few words, the way patients say it, in any language. For example: chest pain, lakwa, ghutan.' },
      { name: 'speciality_id', label: 'Speciality', type: 'lookup', lookup: { table: 'speciality', label: 'name' }, emptyLabel: 'None, only an emergency word' },
      { name: 'urgent', label: 'Can be an emergency', type: 'boolean', help: 'Yes: the desk is asked to check at once whether the patient needs help now. It decides nothing by itself.' }, active,
    ],
  },
  {
    key: 'complaint-words', title: 'Words of complaints', group: 'AI and targets', table: 'topic_word', permission: 'masters.manage', orderBy: 'word',
    intro: 'These words say what a grievance, a low mark or a review is about: billing, waiting, cleanliness. While the desk writes a grievance, the app proposes the kind. A serious word makes it ask whether it is critical.',
    columns: ['word', 'topic', 'serious', 'active'],
    fields: [
      { name: 'word', label: 'Word', type: 'text', required: true, help: 'One word or up to three words, the way patients say it, in any language. For example: cockroach, wrong medicine, રાહ.' },
      { name: 'topic', label: 'What it is about', type: 'select', options: Object.entries(TOPIC).filter(([k]) => k !== 'other').map(([value, label]) => ({ value, label })), help: 'Empty is possible only for a serious word, such as police.' },
      { name: 'serious', label: 'Serious', type: 'boolean', help: 'Yes: harm, a danger, the law or the media. The desk is asked whether it is critical.' }, active,
    ],
  },
  {
    key: 'ad-words', title: 'Words of advertisements', group: 'AI and targets', table: 'ad_word', permission: 'masters.manage', orderBy: 'word',
    intro: 'What an advertisement, a landing page or a promotional message may not say, and what needs a second look. A text with a forbidden word cannot be marked ready, and a page with one cannot go live. This is a first list: the Medical Director should check it.',
    columns: ['word', 'why', 'stop', 'active'],
    fields: [
      { name: 'word', label: 'Word', type: 'text', required: true, help: 'One word or a few words that stand together, in any language. For example: guarantee, best hospital, ગેરંટી.' },
      { name: 'why', label: 'Reason', type: 'text', required: true, help: 'The person who writes reads this. Say what to write instead.' },
      { name: 'stop', label: 'Forbidden', type: 'boolean', help: 'Yes: the text cannot be used until the word is gone. No: the writer is only asked to look again.' }, active,
    ],
  },
  {
    key: 'ai-budget', title: 'Budget of the language model', group: 'AI and targets', table: 'ai_limit', permission: 'masters.manage', orderBy: 'created_at', noAdd: true,
    intro: 'What the language model may cost in one month, for all hospitals together. When the budget is used up it is not asked any more until the next month, and the app works by its own rules, as without it.',
    columns: ['name', 'month_paise', 'in_paise', 'out_paise', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'month_paise', label: 'At most in one month', type: 'rupees', required: true },
      { name: 'in_paise', label: 'Price for one million tokens read', type: 'rupees', required: true, help: 'From the price list of the model that is connected, in rupees and rounded up. A token is about four letters of English.' },
      { name: 'out_paise', label: 'Price for one million tokens written', type: 'rupees', required: true }, { ...active, help: 'No: there is no limit.' },
    ],
  },
  {
    key: 'risk-rules', title: 'What raises the risk of losing a patient', group: 'AI and targets', table: 'risk_rule', permission: 'masters.manage', orderBy: 'display_order', noAdd: true,
    intro: 'The risk of a patient is the sum of these points, from 0 to 99, and always shows its reasons. Points below 0 make the risk smaller, for example for a confirmed visit.',
    columns: ['name', 'points', 'max_points', 'active'],
    fields: [
      { name: 'name', label: 'Rule', type: 'text', required: true },
      { name: 'reason', label: 'What staff read as the reason', type: 'text', help: '{n} is replaced by the number, for example days or calls. Empty: the points count, but no reason is shown.' },
      { name: 'advice', label: 'What to do about it', type: 'text' }, { name: 'advice_doctor', label: 'What the doctor reads instead', type: 'text', help: 'Only where the words above speak about the doctor. Empty: the doctor reads the same.' }, { name: 'for_callers', label: 'It is a call to the patient', type: 'boolean', help: 'Yes: only desks that may see phone numbers read what to do about it.' },
      { name: 'points', label: 'Points for each', type: 'number', required: true, decimals: true, min: -60, max: 60, help: 'For each day, hour, minute or call named in the rule. A rule without a number gives them once.' },
      { name: 'start_at', label: 'Starts counting after', type: 'number', required: true, decimals: true, min: 0, max: 1000, help: 'For example 20: the first 20 minutes give no points.' },
      { name: 'max_points', label: 'Never more points than', type: 'number', required: true, decimals: true, min: 0, max: 60 }, order, active,
    ],
  },
  {
    key: 'visit-rules', title: 'Whom to visit next', group: 'AI and targets', table: 'visit_rule', permission: 'masters.manage', orderBy: 'display_order', noAdd: true,
    intro: 'Why a referring doctor should be visited now. The list of referring doctors is sorted by these points and shows the words. {n} is the number of patients, {m} the patients of the last 30 days, {d} a day.',
    columns: ['name', 'limit_value', 'points', 'active'],
    fields: [
      { name: 'name', label: 'Reason', type: 'text', required: true }, { name: 'reason', label: 'What the team reads', type: 'text', required: true },
      { name: 'limit_value', label: 'Limit', type: 'number', required: true, min: 0, max: 1000, help: 'Fewer than before: patients a month before. Stopped: patients in all. Not visited for long, and new: days. The planned visit needs none.' },
      { name: 'points', label: 'Points', type: 'number', required: true, decimals: true, min: 0, max: 100, help: 'Fewer than before: for each patient a month less. Sends regularly: for each patient in 90 days. The others give their points once.' }, order, active,
    ],
  },
  {
    key: 'warnings', title: 'Warnings on the command centre', group: 'AI and targets', table: 'watch_rule', permission: 'masters.manage', orderBy: 'display_order', noAdd: true,
    intro: 'When the AI watch speaks up. {n} is the number of patients or beds, {x} is the limit below, {who} is the doctor or the source of enquiries it is about.',
    columns: ['name', 'limit_value', 'at_least', 'active'],
    fields: [
      { name: 'name', label: 'Words', type: 'text', required: true }, { name: 'name_one', label: 'Words for one patient', type: 'text' }, { name: 'advice', label: 'What to do about it', type: 'text' },
      { name: 'limit_value', label: 'Limit', type: 'number', required: true, min: 0, max: 100000, help: 'In the unit named in the words: minutes, hours, days, beds or enquiries.' },
      { name: 'at_least', label: 'Only from this many', type: 'number', required: true, min: 0, max: 1000 }, { name: 'serious', label: 'Serious (shown in red)', type: 'boolean' }, order, active,
    ],
  },
  {
    key: 'targets', title: 'Targets of the day', group: 'AI and targets', table: 'measure_target', permission: 'masters.manage', orderBy: 'display_order', noAdd: true,
    intro: 'What the hospital wants to reach. The numbers on the command centre and the boards turn amber and red against these.',
    columns: ['name', 'target', 'unit', 'active'],
    fields: [
      { name: 'name', label: 'Measure', type: 'text', required: true }, { name: 'unit', label: 'Counted in', type: 'select', required: true, options: [{ value: 'count', label: 'Patients' }, { value: 'minutes', label: 'Minutes' }, { value: 'percent', label: 'Per cent' }] },
      { name: 'target', label: 'Target', type: 'number', min: 0, max: 100000, help: 'Leave empty to compare with the usual day of the last week.' }, order, active,
    ],
  },
  {
    key: 'line-stops', title: 'The nine stops of a patient', group: 'How work is passed on', table: 'line_stop', permission: 'masters.manage', orderBy: 'display_order', noAdd: true,
    intro: 'What the stops on the line are called, from the first enquiry to the last follow-up.',
    columns: ['name', 'help'],
    fields: [{ name: 'name', label: 'Name', type: 'text', required: true }, { name: 'help', label: 'What it means', type: 'text' }],
  },
  {
    key: 'task-types', title: 'Kinds of task', group: 'How work is passed on', table: 'task_type', permission: 'journey.manage', orderBy: 'name',
    intro: 'Each kind of work: who owns it and its target time.',
    columns: ['name', 'owner_role_id', 'sla_policy_id', 'active'],
    fields: [
      { name: 'name', label: 'What staff see', type: 'text', required: true, help: 'Plain words, for example "Call the patient back".' },
      { name: 'code', label: 'Short code', type: 'code', required: true },
      role('owner_role_id', 'Desk that does it'),
      { name: 'sla_policy_id', label: 'Target time', type: 'lookup', lookup: { table: 'sla_policy', label: 'name' }, emptyLabel: 'No time limit' },
      { name: 'stop_code', label: 'Stop on the patient\'s line', type: 'lookup', lookup: { table: 'line_stop', label: 'name', by: 'code' }, emptyLabel: 'None' },
      { name: 'show_at_once', label: 'Show it at once', type: 'boolean', help: 'The task stands in "To do now" from the first minute, also when its time limit is tomorrow. Leave it off for work that is planned for a later day.' },
      { name: 'interrupts', label: 'Cannot wait', type: 'boolean', help: 'A red line on every screen of the desk, until somebody has done it. Only for work where minutes count.' },
      { name: 'with_patient', label: 'A talk with the patient', type: 'boolean', help: 'While the patient is in the hospital (OPD, bed or day-care), the task goes to the top of the list: the desk speaks to the patient there instead of calling.' },
      { name: 'stops_at_death', label: 'Stops when the patient has died', type: 'boolean', help: 'Open work of this kind is cancelled, and no new one is made, once a patient is written down as having died.' },
      order, active,
    ],
  },
  {
    key: 'journeys', title: 'Journeys', group: 'How work is passed on', table: 'journey_definition', permission: 'journey.manage', orderBy: 'name',
    intro: 'A journey is a set of stages a patient moves through. It starts when its start event arrives.',
    columns: ['name', 'start_event_name', 'is_training', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'subject_type', label: 'What it follows', type: 'select', required: true, options: [{ value: 'person', label: 'A person' }] },
      { name: 'start_event_name', label: 'Starts on this event', type: 'text', required: true, help: 'Event names are in small letters with dots, for example practice.started.' },
      { name: 'is_training', label: 'Practice journey', type: 'boolean', help: 'Practice journeys can be started by hand from a patient screen.' },
      active,
    ],
  },
  {
    key: 'stages', title: 'Stages', group: 'How work is passed on', table: 'stage', permission: 'journey.manage', orderBy: 'display_order',
    intro: 'The stages of each journey. One stage is the start; end stages close the journey.',
    columns: ['name', 'journey_definition_id', 'display_order', 'is_start', 'is_end'],
    fields: [
      { name: 'journey_definition_id', label: 'Journey', type: 'lookup', required: true, lookup: { table: 'journey_definition', label: 'name' } },
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      order,
      { name: 'is_start', label: 'This is the first stage', type: 'boolean' },
      { name: 'is_end', label: 'Reaching this stage ends the journey', type: 'boolean' },
    ],
  },
  {
    key: 'stage-rules', title: 'When a stage changes', group: 'How work is passed on', table: 'stage_rule', permission: 'journey.manage', orderBy: 'display_order',
    intro: 'When this event arrives, the journey moves to the stage named here.',
    columns: ['on_event_name', 'journey_definition_id', 'from_stage_id', 'to_stage_id', 'active'],
    fields: [
      { name: 'journey_definition_id', label: 'Journey', type: 'lookup', required: true, lookup: { table: 'journey_definition', label: 'name' } },
      { name: 'on_event_name', label: 'When this event arrives', type: 'text', required: true, help: 'For example task.completed.' },
      { name: 'from_stage_id', label: 'Only when in this stage', type: 'lookup', lookup: { table: 'stage', label: 'name' }, emptyLabel: 'Any stage' },
      { name: 'when_task_type_id', label: 'Only for this kind of task', type: 'lookup', lookup: { table: 'task_type', label: 'name' }, emptyLabel: 'Any task' },
      { name: 'to_stage_id', label: 'Move to', type: 'lookup', required: true, lookup: { table: 'stage', label: 'name' } },
      order, active,
    ],
  },
  {
    key: 'automation-rules', title: 'What happens by itself', group: 'How work is passed on', table: 'automation_rule', permission: 'journey.manage', orderBy: 'display_order',
    intro: 'When this event arrives: make a task, finish a task, cancel open tasks or queue a notice.',
    columns: ['on_event_name', 'action', 'journey_definition_id', 'task_type_id', 'active'],
    fields: [
      { name: 'journey_definition_id', label: 'Journey', type: 'lookup', lookup: { table: 'journey_definition', label: 'name' }, emptyLabel: 'No journey (any event)' },
      { name: 'on_event_name', label: 'When this event arrives', type: 'text', required: true, help: 'journey.started, journey.stage.changed and journey.ended can be used too.' },
      { name: 'when_stage_id', label: 'Only when in this stage', type: 'lookup', lookup: { table: 'stage', label: 'name' }, emptyLabel: 'Any stage' },
      { name: 'action', label: 'Do this', type: 'select', required: true, options: [{ value: 'create_task', label: 'Make a task' }, { value: 'complete_task', label: 'Finish a task' }, { value: 'cancel_tasks', label: 'Cancel open tasks' }, { value: 'queue_notification', label: 'Queue a notice' }] },
      { name: 'task_type_id', label: 'Kind of task', type: 'lookup', lookup: { table: 'task_type', label: 'name' }, emptyLabel: 'None', help: 'Needed for "Make a task" and "Finish a task".' },
      { name: 'channel', label: 'Notice goes by', type: 'select', options: [{ value: 'app', label: 'On screen' }, { value: 'whatsapp', label: 'WhatsApp' }, { value: 'sms', label: 'SMS' }, { value: 'email', label: 'Email' }], emptyLabel: 'None' },
      { name: 'template_code', label: 'Notice template code', type: 'text' },
      { ...role('to_role_id', 'Notice goes to', false), emptyLabel: 'Nobody' },
      order, active,
    ],
  },
  {
    key: 'message-templates', title: 'Message templates', group: 'Words and messages', table: 'message_template', permission: 'masters.manage', orderBy: 'name',
    intro: 'Wording of the messages sent to patients. A WhatsApp template can be sent only after WhatsApp has approved it.',
    columns: ['name', 'code', 'language', 'approval_status', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'code', label: 'Short code', type: 'template_code', required: true, help: 'Small letters and underscores, the same as the name given to WhatsApp.' },
      { name: 'channel', label: 'Goes by', type: 'select', required: true, initial: 'whatsapp', options: [{ value: 'whatsapp', label: 'WhatsApp' }, { value: 'sms', label: 'SMS' }, { value: 'email', label: 'Email' }] },
      { name: 'language', label: 'Language', type: 'select', required: true, initial: 'en', options: [{ value: 'en', label: 'English' }, { value: 'gu', label: 'Gujarati' }, { value: 'hi', label: 'Hindi' }] },
      { name: 'body', label: 'Wording', type: 'longtext', required: true, help: 'Use {{name}} where the patient\'s name goes.' },
      { name: 'approval_status', label: 'WhatsApp approval', type: 'select', required: true, initial: 'draft', options: [{ value: 'draft', label: 'Not sent for approval' }, { value: 'submitted', label: 'Sent for approval' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }] },
      { name: 'is_promotional', label: 'Promotional', type: 'boolean', help: 'Promotional messages are not sent to patients who replied STOP.' },
      active,
    ],
  },
  {
    key: 'checklists', title: 'Pre-admission checklists', group: 'Surgery and stay', table: 'checklist_template', permission: 'journey.manage', orderBy: 'name',
    intro: 'The lists of things to get ready before a patient is admitted. The most exact match is used: procedure first, then who pays, then centre.',
    columns: ['name', 'code', 'procedure_id', 'payer_type', 'active'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'code', required: true },
      { name: 'procedure_id', label: 'Only for this procedure', type: 'lookup', lookup: { table: 'procedure', label: 'name' }, emptyLabel: 'Any procedure' },
      { name: 'payer_type', label: 'Only when this pays', type: 'select', emptyLabel: 'Anyone', options: [{ value: 'cash', label: 'Self-pay' }, { value: 'insurance', label: 'Insurance' }, { value: 'corporate', label: 'Corporate' }, { value: 'pmjay', label: 'PMJAY' }, { value: 'other_scheme', label: 'Other scheme' }] },
      { ...centre(false), help: 'Leave as All centres to use it everywhere.' },
      { name: 'for_emergency', label: 'Short list for emergency and direct admissions', type: 'boolean' },
      { name: 'version', label: 'Version', type: 'number', required: true, min: 1, max: 999, initial: '1', help: 'Raise this by one when you change the list, so old cases show which version they used.' },
      active,
    ],
  },
  {
    key: 'checklist-items', title: 'Items on pre-admission checklists', group: 'Surgery and stay', table: 'checklist_item_template', permission: 'journey.manage', orderBy: 'display_order',
    intro: 'Each item has a group, an owner and how many hours before admission it is due. Changes apply to cases whose date is booked afterwards.',
    columns: ['name', 'checklist_template_id', 'group_code', 'owner_role_id', 'due_hours_before', 'active'],
    fields: [
      { name: 'checklist_template_id', label: 'Checklist', type: 'lookup', required: true, lookup: { table: 'checklist_template', label: 'name' } },
      { name: 'group_code', label: 'Group', type: 'select', required: true, options: [{ value: 'identity', label: 'Identity and documents' }, { value: 'money', label: 'Money' }, { value: 'clinical', label: 'Clinical readiness' }, { value: 'consent', label: 'Consent and counselling' }, { value: 'theatre', label: 'Theatre readiness' }, { value: 'room', label: 'Room' }, { value: 'instructions', label: 'Instructions to the patient' }] },
      { name: 'name', label: 'What must be ready', type: 'text', required: true },
      role('owner_role_id', 'Who does it'),
      { name: 'due_hours_before', label: 'Due this many hours before 8 am on the admission day', type: 'number', required: true, min: 0, max: 720, initial: '24' },
      { name: 'only_operation', label: 'Only when an operation is planned', type: 'boolean', help: 'Not asked for when the patient comes in for treatment without an operation.' },
      order, active,
    ],
  },
  {
    key: 'labels', title: 'Screen labels', group: 'Words and messages', table: 'translation', permission: 'masters.manage', orderBy: 'key',
    intro: 'The words on screen in English, Gujarati and Hindi. An empty Gujarati or Hindi box shows the English. # stands for a number, a time or a date: “# days left” is used for 3 days left and 12 days left. * stands for a name: “Chase * for an answer”.',
    columns: ['en', 'gu', 'hi', 'reviewed'],
    fields: [
      { name: 'key', label: 'Label code', type: 'text', required: true, help: 'Small letters, numbers, dots and underscores. Do not change the code of a label that is in use.' },
      { name: 'en', label: 'English', type: 'text', required: true },
      { name: 'gu', label: 'Gujarati', type: 'text' },
      { name: 'hi', label: 'Hindi', type: 'text' },
      { name: 'reviewed', label: 'Checked by someone who speaks the language', type: 'boolean' },
    ],
  },
];

/** The parts of Settings, in the order they are needed when a hospital is set up. */
export const LIST_GROUPS: { name: ListDef['group']; help: string }[] = [
  { name: 'Hospital and beds', help: 'Centres, wards, beds, theatres, visiting hours' },
  { name: 'Doctors and staff', help: 'Who works here, their role, OPD times and desk hours' },
  { name: 'OPD and tests', help: 'Kinds of appointment, tests, health checks' },
  { name: 'Surgery and stay', help: 'Prices, insurers, papers before admission, discharge steps' },
  { name: 'After going home', help: 'Follow-up calls, feedback, leaflets, loyalty cards' },
  { name: 'How work is passed on', help: 'Who does what, how fast, and what happens by itself' },
  { name: 'AI and targets', help: 'What the AI prepares, what raises the risk of losing a patient, warnings and targets' },
  { name: 'Words and messages', help: 'Messages to patients, words on screen, call scripts' },
];

export function getList(key: string): ListDef | undefined {
  return LISTS.find((l) => l.key === key);
}
