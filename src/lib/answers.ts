/**
 * What a patient can say on each kind of call, as large buttons. The database records the answer, books what has to be booked and sends
 * the next step to the right desk; this file only knows the words and what has to be filled in with each answer.
 */
import { daysFrom } from './due';
import type { FeedbackCard } from './feedback';

export type Reason = { code: string; name: string; needs_date?: boolean };
export type Doctor = { id: string; name: string; speciality: string | null; speciality_id: string | null };
export type CardTest = { id: string; name: string; place: string | null; planned_on: string | null; advised_at: string; doctor: string | null; consultant_id: string | null; next_step: string | null; doctor_note: string | null; fasting: boolean };
export type Card = {
  task: { id: string; code: string; type_name: string; title: string; detail: string | null; status: string; due_at: string | null; attempts: number | null; note: string | null; subject_type: string | null; subject_id: string | null; centre_id: string; done_by: string | null };
  person: { id: string; name: string; h1: string; age: number | null; sex: string | null; city: string | null; language: string | null; ticket: string | null } | null;
  phones: string[]; phone_masked: string | null; script: { title: string; body: string; /** Who is calling, and from which hospital. */ me?: string | null; hospital?: string | null; /** The number that patients call. */ number?: string | null } | null; reasons: Reason[];
  last: { at: string; what: string | null; note: string | null; by: string | null }[];
  appointment?: { id: string; at: string; status: string; consultant_id: string; doctor: string | null; type: string | null };
  lead?: { id: string; concern: string | null; speciality: string | null; source: string | null; campaign: string | null; attempts: number; since: string; city: string | null; /** When the patient would like to come, as said on the public page. */ wants_on?: string | null; wants_part?: string | null };
  followup?: { id: string; kind: string; step: string; title: string; due_on: string; note: string | null; consultant_id: string | null; speciality_id: string | null; doctor: string | null; from_doctor: string | null; /** The stay this call belongs to. */ home?: { on: string; op_on: string | null } | null };
  case?: { id: string; procedure: string | null; doctor: string | null; consultant_id: string | null; advised_at: string; planned_on: string | null; decision: string | null; estimate_shared: boolean; open: boolean; needs_theatre?: boolean };
  insurance?: { id: string; payer: string | null; status: string; note: string | null; /** In paise, for desks that may see amounts. */ asked?: number | null; given?: number | null };
  /** A second opinion that has to be told, or was told and the patient is thinking. */
  /** An emergency that did not come. */ emergency?: { id: string; what: string; came_by: string | null; at: string; note: string | null };
  opinion?: { id: string; ref: string; question: string; text: string | null; advice: string | null; consultant_id: string | null; speciality_id: string | null; doctor: string | null; told_at: string | null; said: string | null };
  /** The feedback of an unhappy patient, with what the stay itself shows. */ feedback?: FeedbackCard | null;
  tests?: CardTest[]; doctors?: Doctor[];
  ask?: { id: string; question: string; answer: string | null; from_desk: string | null; from_name: string; at: string };
  report?: { id: string; test: string; reported_at: string | null; critical: boolean; place: string | null; in_bed: boolean; doctor: string | null };
  also: { kind: string; what: string | null; doctor: string | null; state: string; state_on: string | null; desk: string | null }[];
};

export type Field = 'slot' | 'on' | 'at' | 'reason' | 'tests' | 'report' | 'coming' | 'grievance';
export type Answer = {
  key: string; label: string; after: string; fields?: Field[];
  /** The question above the day, and the first day that can be picked. */
  day?: { label: string; from: 'today' | 'tomorrow' };
  /** The question above the note box, when a note has to be written with this answer. */
  note?: string;
  /** The answer is recorded on another screen. */
  href?: string;
};

export const NO_ANSWER: Answer = { key: 'no_answer', label: 'No answer', after: 'It comes back on the list for another try.' };
/** On every call: the patient needs help now, whatever the call was about. The hospital sees it at once. */
export const EMERGENCY: Answer = { key: 'emergency', label: 'Needs help now, comes to us', after: 'The hospital sees it at once and gets ready. If nobody comes, we call again.', fields: ['coming'] };
export const AGAIN: Answer = { key: 'again', label: 'Call again later', after: 'It comes back on the list at that time.', fields: ['at'] };

/** The answers of one call, most useful first. "No answer" and "Call again later" are on every call, in the same place. */
export function answersFor(card: Card): Answer[] {
  const { code, subject_type } = card.task;
  const person = card.person?.id ?? '';
  if (subject_type === 'lead') return [
    { key: 'book', label: 'Book an appointment', after: 'The front desk will expect the patient.', fields: ['slot'] },
    { key: 'not_interested', label: 'Not interested', after: 'The enquiry is closed, with the reason.', fields: ['reason'] },
    { key: 'wrong', label: 'Wrong number', after: 'The enquiry is closed.' },
  ];
  // A patient we know who rang and was not picked up. An open enquiry of the patient is dealt with above.
  if (code === 'MISSED_CALLBACK') return [
    { key: 'book', label: 'Book an appointment', after: 'The front desk will expect the patient.', fields: ['slot'] },
    { key: 'done', label: 'Question answered', after: 'This is finished.', note: 'What did the patient need?' },
    { key: 'problem', label: 'Has a problem', after: 'The patient desk is told at once.', note: 'What is the problem?' },
  ];
  if (code === 'VISIT_BOOK' || (code === 'FOLLOWUP' && card.followup?.kind === 'visit')) return [
    { key: 'book', label: 'Book the visit', after: 'The front desk will expect the patient.', fields: ['slot'] },
    { key: 'later', label: 'Will come later', after: 'We call again just before that day.', fields: ['on'], day: { label: 'Around which day?', from: 'tomorrow' } },
    { key: 'declined', label: 'Not coming', after: 'The visit is closed, with the reason.', fields: ['reason'] },
    { key: 'concern', label: 'Has a problem', after: code === 'FOLLOWUP' ? 'The doctor’s team is told at once. We call again tomorrow to book the visit.' : 'The patient desk is told at once. We call again tomorrow to book the visit.', note: 'What is the problem?' },
  ];
  switch (code) {
    case 'APPT_CONFIRM': return [
      { key: 'coming', label: 'Yes, coming', after: 'The front desk sees that the patient is coming.' },
      { key: 'move', label: 'Wants another time', after: 'The old time is given up and the new one is booked.', fields: ['slot'] },
      { key: 'cancel', label: 'Not coming', after: 'The appointment is cancelled, with the reason.', fields: ['reason'] },
    ];
    case 'NO_SHOW_CALLBACK': return [
      { key: 'book', label: 'Book again', after: 'The front desk will expect the patient.', fields: ['slot'] },
      { key: 'declined', label: 'Does not want to come', after: 'It is closed, with the reason.', fields: ['reason'] },
    ];
    // Told to come at once, and nobody arrived.
    case 'EMERGENCY_MISSED': return [
      { key: 'emergency', label: 'Is on the way now', after: 'The hospital sees it at once and gets ready.', fields: ['coming'] },
      { key: 'book', label: 'Better, wants a visit', after: 'The front desk will expect the patient.', fields: ['slot'] },
      { key: 'declined', label: 'Not coming', after: 'It is closed, with the reason.', fields: ['reason'] },
    ];
    case 'TEST_CALL': return [
      { key: 'later', label: 'Will come for the test', after: 'We call again if the patient does not come that day.', fields: ['tests', 'on'], day: { label: 'Which day?', from: 'today' } },
      { key: 'outside', label: 'Doing it somewhere else', after: 'We ask for the report, so the doctor can see it.', fields: ['tests', 'report'] },
      { key: 'declined', label: 'Not doing it', after: 'It is closed, with the reason.', fields: ['tests', 'reason'] },
    ];
    case 'TEST_TELL': return [
      { key: 'told', label: 'Told the patient', after: 'The test is finished.' },
      { key: 'told_book', label: 'Told, and book a visit', after: 'The front desk will expect the patient.', fields: ['slot'] },
    ];
    case 'CASE_FOLLOW_UP': case 'ADMIT_MISSED': case 'SURGERY_REDATE': return [
      { key: 'date', label: 'Gave a date', after: 'Every desk starts getting ready for that day.', fields: ['on'], day: { label: 'Which day will the patient be admitted?', from: 'today' } },
      { key: 'see_doctor', label: 'Wants to meet the doctor again', after: 'We call again after the visit.', fields: ['slot'] },
      { key: 'thinking', label: 'Still thinking', after: 'We call again in a few days.' },
      { key: 'comparing', label: 'Asking other hospitals', after: 'We call again in a few days.' },
      { key: 'lost', label: 'Not going ahead', after: 'It is closed, with the reason.', fields: ['reason'] },
    ];
    case 'INSURANCE_TELL': return card.case?.open && card.case.planned_on && daysFrom(card.case.planned_on) >= 0 ? [
      { key: 'told', label: 'Told, the date stays', after: 'This is finished.' },
      { key: 'date', label: 'Told, wants another day', after: 'Every desk sees the new day.', fields: ['on'], day: { label: 'Which day?', from: 'today' } },
      { key: 'lost', label: 'Not going ahead', after: 'It is closed, with the reason.', fields: ['reason'] },
    ] : card.case?.open ? [
      { key: 'date', label: 'Told, and gave a date', after: 'Every desk starts getting ready for that day.', fields: ['on'], day: { label: 'Which day will the patient be admitted?', from: 'today' } },
      { key: 'told', label: 'Told, no date yet', after: 'We call again in a few days.' },
      { key: 'lost', label: 'Not going ahead', after: 'It is closed, with the reason.', fields: ['reason'] },
    ] : [{ key: 'told', label: 'Told the patient', after: 'This is finished.' }];
    case 'PREOP_CALL': return [
      { key: 'ready', label: card.case?.planned_on && daysFrom(card.case.planned_on) === 0 ? 'Ready, coming today' : 'Ready, coming tomorrow', after: 'The admission desk and the ward will expect the patient.' },
      { key: 'problem', label: 'Something is not ready', after: 'The counsellor is asked at once. This call comes back in 2 hours.', note: 'What is not ready?' },
      { key: 'date', label: 'Wants another day', after: 'Every desk sees the new day.', fields: ['on'], day: { label: 'Which day?', from: 'tomorrow' } },
    ];
    case 'DAYCARE_CONFIRM': return [
      { key: 'coming', label: 'Yes, coming', after: 'The day-care desk will expect the patient.' },
      { key: 'move', label: 'Wants another day', after: '', href: `/daycare/new?move=${card.task.subject_id ?? ''}` },
      { key: 'not_coming', label: 'Not coming', after: 'The chair is given up. We call again to fix another day.', note: 'Why not?' },
    ];
    case 'HC_CONFIRM': return [
      { key: 'coming', label: 'Yes, coming', after: 'The front desk will expect the patient.' },
      { key: 'move', label: 'Wants another day', after: 'We call again the day before the new day.', fields: ['on'], day: { label: 'Which day?', from: 'tomorrow' } },
      { key: 'not_coming', label: 'Not coming', after: 'The health check is cancelled.', note: 'Why not?' },
    ];
    case 'DAYCARE_MISSED': return [
      { key: 'book', label: 'Book another session', after: '', href: `/daycare/new?person=${person}${card.task.subject_type === 'daycare_session' ? `&again=${card.task.subject_id}` : ''}` },
      { key: 'stopped', label: 'Not coming for it any more', after: 'It is closed.', note: 'What did the patient say?' },
    ];
    case 'HC_MISSED': return [
      { key: 'book', label: 'Book it again', after: '', href: `/health-checks/new?person=${person}${card.task.subject_type === 'health_check' ? `&again=${card.task.subject_id}` : ''}` },
      { key: 'declined', label: 'Does not want it', after: 'It is closed, with the reason.', fields: ['reason'] },
    ];
    case 'HC_REPEAT': return [
      { key: 'book', label: 'Book the health check', after: '', href: `/health-checks/new?person=${person}${card.task.subject_type === 'health_check' ? `&again=${card.task.subject_id}` : ''}` },
      { key: 'declined', label: 'Not this year', after: 'It is closed, with the reason.', fields: ['reason'] },
    ];
    case 'FOLLOWUP': return card.followup?.step.startsWith('OUTCOMEQ:') ? [
      { key: 'questions', label: 'Ask the questions', after: '', href: `/followups/${card.followup.id}` },
      { key: 'concern', label: 'Has a problem', after: 'The doctor’s team is told at once.', note: 'What is the problem?' },
    ] : card.followup?.kind === 'survey' ? [
      { key: 'score', label: 'Take the feedback', after: '', href: `/surveys/new?followup=${card.followup.id}` },
      { key: 'concern', label: 'Has a problem', after: 'The doctor’s team is told at once.', note: 'What is the problem?' },
    ] : [
      { key: 'fine', label: 'All fine', after: 'The next follow-up comes on its own day.' },
      { key: 'concern', label: 'Has a problem', after: 'The doctor’s team is told at once.', note: 'What is the problem?' },
    ];
    case 'SO_SHARE': case 'SO_ASK': {
      const first = code === 'SO_SHARE'; const op = ['surgery_advised', 'agree'].includes(card.opinion?.advice ?? '');
      return [
        ...(first && card.opinion?.advice === 'no_action' ? [{ key: 'told', label: 'Told the patient', after: 'This is finished.' }] : []),
        { key: 'book', label: first ? 'Told, book the visit' : 'Book the visit', after: 'The front desk will expect the patient.', fields: ['slot'] },
        ...(op ? [{ key: 'operation', label: first ? 'Told, wants the operation here' : 'Wants the operation here', after: 'The counsellor explains the cost and fixes the day.', note: 'Which operation?' }] : []),
        { key: 'later', label: first ? 'Told, will come later' : 'Will come later', after: 'We call again just before that day.', fields: ['on'], day: { label: 'Around which day?', from: 'tomorrow' } },
        { key: 'thinking', label: first ? 'Told, still thinking' : 'Still thinking', after: 'We call again in 3 days.' },
        { key: 'declined', label: first ? 'Told, does not want it' : 'Does not want it', after: 'It is closed, with the reason.', fields: ['reason'] },
      ];
    }
    // A patient who gave 6 or less. What cannot be put right on the phone goes on in the grievance register, with a person and a time limit.
    case 'SERVICE_RECOVERY': return [
      { key: 'settled', label: 'Spoke, it is put right', after: 'This is finished.', note: 'What did the patient say, and what was done?' },
      ...(card.feedback?.register === false ? [] : [{ key: 'grievance', label: 'Still has to be put right', after: 'It goes on in the grievance register. You have it until you give it to somebody else.', fields: ['grievance'], note: 'What has to be put right?' } as Answer]),
      { key: 'declined', label: 'Does not want to talk about it', after: 'This is finished.' },
      ...((card.task.attempts ?? 0) >= 3 ? [{ key: 'not_reached', label: 'Could not be reached', after: 'It is closed, with your note.', note: 'What did you try?' }] : []),
    ];
    case 'FOLLOWUP_UNREACHED': return [
      { key: 'fine', label: 'Reached, all fine', after: 'This is finished.' },
      { key: 'concern', label: 'Reached, has a problem', after: 'The doctor’s team is told at once.', note: 'What is the problem?' },
      { key: 'not_found', label: 'Could not be found', after: 'It is closed, with your note.', note: 'What did you try?' },
    ];
    default: return [];
  }
}

/** What happened on an earlier call, in words. */
export const CALL_WORD: Record<string, string> = {
  spoke: 'Spoke to the patient', no_answer: 'No answer', busy: 'Busy', switched_off: 'Switched off', wrong_number: 'Wrong number', thinking: 'Still thinking', comparing: 'Asking other hospitals', declined: 'Said no',
  date_given: 'Gave a date', counselling: 'Counselled', follow_up: 'Follow-up call', consultant_callback: 'Doctor spoke to the patient',
};
/** What the doctor wants after seeing a report. */
export const NEXT_STEP: Record<string, string> = { fine: 'The report is fine', come_back: 'Come back to the doctor', surgery: 'Needs an operation', call_now: 'The doctor wants to speak to the patient today' };

/** A number as it is dialled and as it is read: "+919825012345" is shown as "98250 12345". */
export function phoneText(mobile: string): string {
  const d = mobile.replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `${d.slice(0, 5)} ${d.slice(5)}` : mobile;
}
