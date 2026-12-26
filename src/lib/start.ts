import { mayOpen } from './rights';

/** Where a desk begins when nothing is waiting for it. The first one is what the desk does most. */
export type Start = { key: string; href: string; label: string; help: string; icon: string };

const STEPS: Record<string, Omit<Start, 'key'>> = {
  call: { href: '/leads/new', label: 'A patient is calling', help: 'Write down who it is, and book the visit during the call.', icon: 'calls' },
  book: { href: '/appointments/new', label: 'Book an appointment', help: 'The patient knows which doctor and which day.', icon: 'appointments' },
  checkin: { href: '/opd/walk-in', label: 'Check in a patient', help: 'With or without an appointment. The token comes at once.', icon: 'checkin' },
  admit: { href: '/admissions/direct', label: 'Emergency or direct admission', help: 'For a patient who comes without a plan.', icon: 'arrivals' },
  beds: { href: '/beds', label: 'See the beds', help: 'Which bed is free, taken or being cleaned.', icon: 'beds' },
  coming: { href: '/admissions', label: 'See who is coming in', help: 'Today and in the next days.', icon: 'arrivals' },
  ward: { href: '/inpatients', label: 'See the patients in bed', help: 'With the plan of today.', icon: 'ward' },
  rounds: { href: '/rounds', label: 'Go on a round', help: 'Bed by bed. Works without internet too.', icon: 'rounds' },
  surgery: { href: '/cases', label: 'See the surgery patients', help: 'Everyone advised an operation or admission.', icon: 'surgery' },
  prices: { href: '/packages', label: 'Look up a package price', help: 'By operation and room.', icon: 'packages' },
  insurance: { href: '/cashless/new', label: 'Start an insurance request', help: 'For a patient who pays through an insurer or a scheme.', icon: 'insurance' },
  going: { href: '/discharge', label: 'See who is going home', help: 'And which desk has each step.', icon: 'discharge' },
  theatre: { href: '/ot/new', label: 'Book a theatre', help: 'Theatre, surgeon and time, with clashes shown.', icon: 'theatre' },
  day: { href: '/ot', label: 'See the theatre day', help: 'Every theatre with its operations.', icon: 'theatre' },
  tests: { href: '/diagnostics', label: 'See the tests', help: 'From advised to patient told.', icon: 'tests' },
  care: { href: '/home-care/new', label: 'Arrange home care', help: 'Nurse, physio or equipment at home.', icon: 'homecare' },
  recovery: { href: '/followups', label: 'See the follow-ups', help: 'Calls and visits after going home.', icon: 'followups' },
  campaign: { href: '/marketing/new', label: 'Start a campaign', help: 'With its own link, so that every enquiry is counted.', icon: 'marketing' },
  upload: { href: '/leads/import', label: 'Upload enquiries', help: 'A list from Excel or another system.', icon: 'leads' },
};

const BY_ROLE: Record<string, string[]> = {
  call_centre_agent: ['call', 'book'], call_centre_head: ['call', 'book', 'upload'], front_desk: ['checkin', 'book', 'call'], admission_desk: ['admit', 'coming', 'beds'], room_coordinator: ['beds', 'coming', 'going'],
  counsellor: ['surgery', 'prices', 'book'], cashless_desk: ['insurance', 'surgery'], billing: ['going', 'insurance'], nursing_incharge: ['rounds', 'ward', 'going'], ot_coordinator: ['theatre', 'day'], diagnostics_desk: ['tests'], pharmacy: ['going'],
  followup_desk: ['recovery', 'care', 'book'], patient_coordinator: ['checkin', 'ward', 'surgery'], marketing_head: ['campaign', 'upload'],
};

/** At most three, and only what the person may open. */
export function startsFor(role: string | null, has: (permission: string) => boolean): Start[] {
  return ((role && BY_ROLE[role]) || []).map((key) => ({ key, ...STEPS[key] })).filter((s) => mayOpen(s.href, has)).slice(0, 3);
}
/** For a manager whose hospital has no patient yet: the ways in which the first ones come. */
export const firstWays = (has: (permission: string) => boolean): { href: string; label: string }[] => [STEPS.checkin, STEPS.call, STEPS.upload].filter((s) => mayOpen(s.href, has)).map((s) => ({ href: s.href, label: s.label }));
export const ROLES_WITH_START = Object.keys(BY_ROLE);
