import { formatDateIST, formatDateTimeIST, formatRupees, maskMobile } from '@/lib/format';

/** Everything the Events tab knows about each kind of data an event holds. One entry per tab inside an event. */
export type EventField = {
  name: string; label: string; type: 'text' | 'longtext' | 'number' | 'date' | 'time' | 'select' | 'boolean' | 'rupees';
  required?: boolean; options?: { value: string; label: string }[]; help?: string;
};
export type Row = Record<string, unknown>;
export type EventTab = {
  key: string; label: string; table: string; select: string; order: { column: string; ascending: boolean }[];
  search?: string; title: (r: Row) => string; lines: (r: Row) => (string | null)[];
  /** Tabs with fields can be added to and edited. The others are records of what happened. */
  fields?: EventField[]; addLabel?: string; empty: string;
};

export const EVENT_TYPE: Record<string, string> = {
  conference: 'Conference or CME', workshop: 'Workshop or training day', public_talk: 'Public health talk', enclave: 'Growth Partner Enclave', staff_event: 'Staff event', camp: 'Camp',
};
export const REG_STATUS: Record<string, string> = {
  pending: 'Waiting for approval', registered: 'Registered', cancelled: 'Cancelled', no_show: 'Did not come', rejected: 'Not accepted', blacklisted: 'Blocked',
};

const s = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v));
const who = (r: Row) => {
  const reg = r.registration as { person?: { full_name?: string } | null } | null;
  return reg?.person?.full_name ?? s(r.recipient_name) ?? s(r.name_snapshot) ?? 'Delegate';
};
const day = (r: Row) => (r.day_number ? `Day ${String(r.day_number)}` : null);
const join = (...parts: (string | null | false | undefined)[]) => parts.filter(Boolean).join(' · ') || null;
const time = (v: unknown) => (v ? String(v).slice(0, 5) : '');
const WHO = 'registration:registration_id(person:person_id(full_name))';
const yesNo = [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }];

export const EVENT_TABS: EventTab[] = [
  {
    key: 'attendance', label: 'Attendance', table: 'programme_attendance', select: `id, day_number, track_codes, confirmed_at, checked_in_at, attendance_verified, cancelled_at, cancelled_reason, ${WHO}`,
    order: [{ column: 'day_number', ascending: true }, { column: 'checked_in_at', ascending: false }], empty: 'No attendance is recorded for this event.',
    title: who,
    lines: (r) => [join(day(r), r.checked_in_at ? `checked in ${formatDateTimeIST(String(r.checked_in_at))}` : 'did not check in', r.attendance_verified ? 'attendance confirmed' : null),
      (r.track_codes as string[] | null)?.length ? `Tracks: ${(r.track_codes as string[]).join(', ')}` : null, r.cancelled_at ? `Cancelled: ${s(r.cancelled_reason) ?? ''}` : null],
  },
  {
    key: 'checkins', label: 'Check-ins', table: 'programme_checkin', select: `id, scan_type, day_number, scanned_at, scanned_by_name, notes, ${WHO}`,
    order: [{ column: 'scanned_at', ascending: false }], empty: 'Nobody has been checked in yet.',
    title: who,
    lines: (r) => [join({ checkin: 'Entry', food: 'Food', gift: 'Gift or kit' }[String(r.scan_type)] ?? String(r.scan_type), day(r), formatDateTimeIST(String(r.scanned_at)), r.scanned_by_name ? `by ${String(r.scanned_by_name)}` : null), s(r.notes)],
  },
  {
    key: 'sessions', label: 'Programme', table: 'programme_session', select: 'id, day_number, start_time, end_time, session_type, title, subtitle, description, procedure_name, hall, display_order, visible',
    order: [{ column: 'day_number', ascending: true }, { column: 'start_time', ascending: true }], search: 'title', addLabel: 'Add a session', empty: 'No sessions yet. Add the first one.',
    title: (r) => String(r.title),
    lines: (r) => [join(day(r), `${time(r.start_time)} to ${time(r.end_time)}`, s(r.hall), s(r.session_type)), s(r.subtitle), s(r.procedure_name), r.visible === false ? 'Hidden from the public programme' : null],
    fields: [
      { name: 'title', label: 'Title', type: 'text', required: true }, { name: 'subtitle', label: 'Subtitle', type: 'text' },
      { name: 'day_number', label: 'Day of the event (1, 2, …)', type: 'number', required: true },
      { name: 'start_time', label: 'Starts', type: 'time', required: true }, { name: 'end_time', label: 'Ends', type: 'time', required: true },
      { name: 'session_type', label: 'Kind', type: 'text', required: true, help: 'For example: live surgery, talk, panel, break, workshop.' },
      { name: 'hall', label: 'Hall', type: 'text' }, { name: 'procedure_name', label: 'Procedure (for live surgery)', type: 'text' },
      { name: 'description', label: 'Description', type: 'longtext' }, { name: 'visible', label: 'Show on the public programme', type: 'boolean' },
    ],
  },
  {
    key: 'faculty', label: 'Faculty', table: 'programme_faculty', select: 'id, full_name, designation, qualifications, bio, role, speciality_text, organisation, city, invitation_status, display_order, is_featured, active',
    order: [{ column: 'display_order', ascending: true }, { column: 'full_name', ascending: true }], search: 'full_name', addLabel: 'Add faculty', empty: 'No faculty yet. Add the first one.',
    title: (r) => String(r.full_name),
    lines: (r) => [join(s(r.role), s(r.designation), s(r.speciality_text)), join(s(r.organisation), s(r.city)), r.invitation_status ? `Invitation: ${String(r.invitation_status)}` : null, r.active === false ? 'Not active' : null],
    fields: [
      { name: 'full_name', label: 'Name', type: 'text', required: true }, { name: 'role', label: 'Role at the event', type: 'text', required: true, help: 'For example: operating faculty, speaker, chairperson, moderator.' },
      { name: 'designation', label: 'Designation', type: 'text' }, { name: 'qualifications', label: 'Qualifications', type: 'text' }, { name: 'speciality_text', label: 'Speciality', type: 'text' },
      { name: 'organisation', label: 'Hospital or organisation', type: 'text' }, { name: 'city', label: 'City', type: 'text' },
      { name: 'invitation_status', label: 'Invitation', type: 'select', options: [{ value: 'invited', label: 'Invited' }, { value: 'confirmed', label: 'Confirmed' }, { value: 'declined', label: 'Declined' }] },
      { name: 'bio', label: 'Short bio', type: 'longtext' }, { name: 'display_order', label: 'Order in the list', type: 'number' }, { name: 'active', label: 'Active', type: 'boolean' },
    ],
  },
  {
    key: 'tracks', label: 'Tracks', table: 'programme_track', select: 'id, code, name, short_label, day_number, description, cme_credit_hours, display_order, active',
    order: [{ column: 'display_order', ascending: true }], addLabel: 'Add a track', empty: 'No tracks. Tracks are optional; add them when the event runs parallel streams.',
    title: (r) => String(r.name),
    lines: (r) => [join(`Code ${String(r.code)}`, day(r), r.cme_credit_hours ? `${String(r.cme_credit_hours)} CME hours` : null), s(r.description)],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'text', required: true },
      { name: 'day_number', label: 'Day of the event', type: 'number' }, { name: 'cme_credit_hours', label: 'CME hours', type: 'number' },
      { name: 'description', label: 'Description', type: 'longtext' }, { name: 'display_order', label: 'Order in the list', type: 'number' }, { name: 'active', label: 'Active', type: 'boolean' },
    ],
  },
  {
    key: 'categories', label: 'Categories and fees', table: 'programme_category', select: 'id, code, name, fee_paise, capacity, display_order, active',
    order: [{ column: 'display_order', ascending: true }], addLabel: 'Add a category', empty: 'No registration categories. Add them when delegates register in different groups or pay different fees.',
    title: (r) => String(r.name),
    lines: (r) => [join(`Code ${String(r.code)}`, r.fee_paise ? `Fee ${formatRupees(Number(r.fee_paise))}` : 'No fee', r.capacity ? `${String(r.capacity)} places` : null), r.active === false ? 'Not active' : null],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'code', label: 'Short code', type: 'text', required: true },
      { name: 'fee_paise', label: 'Fee in rupees', type: 'rupees' }, { name: 'capacity', label: 'Places', type: 'number' },
      { name: 'display_order', label: 'Order in the list', type: 'number' }, { name: 'active', label: 'Active', type: 'boolean' },
    ],
  },
  {
    key: 'messages', label: 'Messages', table: 'programme_message', select: 'id, channel, direction, message_kind, to_mobile, recipient_name, body, status, sent_at, delivered_at, read_at, failed_at, failure_reason, created_at',
    order: [{ column: 'created_at', ascending: false }], search: 'recipient_name', empty: 'No messages were sent for this event.',
    title: (r) => s(r.recipient_name) ?? 'Message',
    lines: (r) => [join(String(r.message_kind).replace(/_/g, ' '), s(r.channel), maskMobile(s(r.to_mobile))), join(String(r.status), r.sent_at ? `sent ${formatDateTimeIST(String(r.sent_at))}` : null, r.read_at ? 'read' : r.delivered_at ? 'delivered' : null),
      r.status === 'failed' ? `Failed: ${String(r.failure_reason ?? 'no reason recorded').slice(0, 120)}` : null, r.body ? String(r.body).slice(0, 160) : null],
  },
  {
    key: 'prints', label: 'Badges and prints', table: 'programme_print_job', select: `id, kind, day_number, name_snapshot, status, requested_by, error, requested_at, printed_at, ${WHO}`,
    order: [{ column: 'requested_at', ascending: false }], search: 'name_snapshot', empty: 'Nothing was printed for this event.',
    title: (r) => s(r.name_snapshot) ?? who(r),
    lines: (r) => [join(String(r.kind), day(r), String(r.status), r.printed_at ? `printed ${formatDateTimeIST(String(r.printed_at))}` : null), r.error ? `Problem: ${String(r.error)}` : null],
  },
  {
    key: 'codes', label: 'Invite codes', table: 'programme_invite_code', select: 'id, code, status, max_uses, used_count, batch_label, notes, expires_at',
    order: [{ column: 'code', ascending: true }], search: 'code', addLabel: 'Add an invite code', empty: 'No invite codes. They are optional; add them when registration is by invitation.',
    title: (r) => String(r.code),
    lines: (r) => [join(String(r.status), `used ${String(r.used_count ?? 0)} of ${String(r.max_uses ?? 1)}`, s(r.batch_label)), s(r.notes)],
    fields: [
      { name: 'code', label: 'Code', type: 'text', required: true },
      { name: 'status', label: 'Status', type: 'select', required: true, options: [{ value: 'active', label: 'Active' }, { value: 'used', label: 'Used' }, { value: 'partial', label: 'Partly used' }, { value: 'expired', label: 'Expired' }, { value: 'revoked', label: 'Withdrawn' }] },
      { name: 'max_uses', label: 'How many people can use it', type: 'number' }, { name: 'batch_label', label: 'Batch (who it was given to)', type: 'text' }, { name: 'notes', label: 'Note', type: 'text' },
    ],
  },
  {
    key: 'slots', label: 'Workshop slots', table: 'programme_slot', select: `id, slot_type, day_number, start_time, end_time, assigned_at, notes, ${WHO}`,
    order: [{ column: 'day_number', ascending: true }, { column: 'start_time', ascending: true }], empty: 'No workshop or dry-lab slots for this event.',
    title: (r) => `${join(day(r), `${time(r.start_time)} to ${time(r.end_time)}`) ?? 'Slot'}`,
    lines: (r) => [(r.registration as object | null) ? `Given to ${who(r)}` : 'Free', join(s(r.slot_type), s(r.notes))],
  },
  {
    key: 'feedback', label: 'Feedback', table: 'programme_feedback', select: `id, overall_rating, surgery_quality, venue_rating, food_rating, drylab_rating, would_recommend, best_part, improve, attend_next_year, additional_comments, speciality_text, submitted_at, ${WHO}`,
    order: [{ column: 'submitted_at', ascending: false }], empty: 'No feedback has been given for this event.',
    title: (r) => `Overall ${String(r.overall_rating)} of 5`,
    lines: (r) => [join((r.registration as object | null) ? who(r) : null, s(r.speciality_text), r.submitted_at ? formatDateIST(String(r.submitted_at)) : null),
      join(r.surgery_quality ? `sessions ${String(r.surgery_quality)}` : null, r.venue_rating ? `venue ${String(r.venue_rating)}` : null, r.food_rating ? `food ${String(r.food_rating)}` : null, r.would_recommend === true ? 'would recommend' : r.would_recommend === false ? 'would not recommend' : null),
      r.best_part ? `Best: ${String(r.best_part)}` : null, r.improve ? `To improve: ${String(r.improve)}` : null, s(r.additional_comments)],
  },
  {
    key: 'certificates', label: 'Certificates', table: 'programme_certificate', select: 'id, certificate_number, recipient_name, role_label, cme_hours, status, issued_at, sent_at',
    order: [{ column: 'issued_at', ascending: false }], search: 'recipient_name', empty: 'No certificates have been issued for this event.',
    title: (r) => String(r.recipient_name),
    lines: (r) => [join(`No. ${String(r.certificate_number)}`, s(r.role_label), r.cme_hours ? `${String(r.cme_hours)} CME hours` : null), join(s(r.status), r.sent_at ? `sent ${formatDateIST(String(r.sent_at))}` : null)],
  },
  {
    key: 'sponsors', label: 'Sponsors', table: 'programme_sponsor', select: 'id, tier, name, website_url, description, contact_name, contact_email, contact_phone, stall, package_value_paise, notes, display_order, visible',
    order: [{ column: 'display_order', ascending: true }, { column: 'name', ascending: true }], search: 'name', addLabel: 'Add a sponsor', empty: 'No sponsors or exhibitors yet.',
    title: (r) => String(r.name),
    lines: (r) => [join(s(r.tier), r.package_value_paise ? `Package ${formatRupees(Number(r.package_value_paise))}` : null, r.stall ? `Stall ${String(r.stall)}` : null), join(s(r.contact_name), s(r.contact_phone)), s(r.notes)],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'tier', label: 'Package or tier', type: 'text' }, { name: 'package_value_paise', label: 'Package value in rupees', type: 'rupees' },
      { name: 'stall', label: 'Stall', type: 'text' }, { name: 'contact_name', label: 'Contact person', type: 'text' }, { name: 'contact_phone', label: 'Contact phone', type: 'text' },
      { name: 'contact_email', label: 'Contact email', type: 'text' }, { name: 'notes', label: 'What they get, and notes', type: 'longtext' },
    ],
  },
  {
    key: 'money', label: 'Money', table: 'programme_payment', select: 'id, kind, amount_paise, status, method, reference, paid_at, notes',
    order: [{ column: 'paid_at', ascending: false }], addLabel: 'Add an amount', empty: 'No money is recorded for this event.',
    title: (r) => `${{ registration: 'Registration fee', sponsorship: 'Sponsorship', expense: 'Expense' }[String(r.kind)] ?? String(r.kind)}: ${formatRupees(Number(r.amount_paise))}`,
    lines: (r) => [join({ pending: 'Not received yet', received: 'Received or paid', refunded: 'Refunded', failed: 'Failed' }[String(r.status)] ?? s(r.status), s(r.method), r.paid_at ? formatDateIST(String(r.paid_at)) : null, s(r.reference)), s(r.notes)],
    fields: [
      { name: 'kind', label: 'Kind', type: 'select', required: true, options: [{ value: 'registration', label: 'Registration fee received' }, { value: 'sponsorship', label: 'Sponsorship received' }, { value: 'expense', label: 'Expense paid' }] },
      { name: 'amount_paise', label: 'Amount in rupees', type: 'rupees', required: true },
      { name: 'status', label: 'Status', type: 'select', required: true, options: [{ value: 'received', label: 'Received or paid' }, { value: 'pending', label: 'Not received yet' }, { value: 'refunded', label: 'Refunded' }] },
      { name: 'method', label: 'How (cash, UPI, bank)', type: 'text' }, { name: 'reference', label: 'Reference number', type: 'text' }, { name: 'paid_at', label: 'Date', type: 'date' }, { name: 'notes', label: 'What for', type: 'text' },
    ],
  },
];

export const BOOLEAN_OPTIONS = yesNo;
export function tabByKey(key: string | undefined): EventTab | undefined {
  return EVENT_TABS.find((t) => t.key === key);
}
