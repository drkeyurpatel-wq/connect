/**
 * Every staff screen in one list, and the short menu each role gets. A role sees three to five screens; everything else the
 * person may open is on the More page, with a line saying what it is for. A new department adds a row here.
 */
import { STOPS, type StopKey } from './line';

type Has = (permission: string) => boolean;
export type AreaKey = 'patients' | 'before' | 'stay' | 'after' | 'growth' | 'numbers';
export type Screen = { key: string; href: string; /** Another address that belongs to the same entry of the menu. */ also?: string; label: string; help: string; area: AreaKey; icon: string; show: (has: Has, role: string | null) => boolean };

export const AREAS: { key: AreaKey; label: string }[] = [
  { key: 'patients', label: 'Patients and work' }, { key: 'before', label: 'Before admission' }, { key: 'stay', label: 'In the hospital' },
  { key: 'after', label: 'After going home' }, { key: 'growth', label: 'Growth' }, { key: 'numbers', label: 'Numbers and set-up' },
];

const any = (...codes: string[]) => (has: Has) => codes.some(has);
const all = () => true;

export const SCREENS: Screen[] = [
  { key: 'work', href: '/work', label: 'My work', help: 'What is waiting for you, most urgent first.', area: 'patients', icon: 'work', show: (_h, role) => role !== 'security' },
  { key: 'road', href: '/road', label: 'Command centre', help: 'Where every patient is, what is late, and what the AI warns about.', area: 'patients', icon: 'road', show: any('line.view') },
  { key: 'slipping', href: '/slipping', label: 'Not followed up', help: 'Patients with something late, or with nobody looking after them.', area: 'patients', icon: 'slipping', show: any('line.view') },
  { key: 'ai', href: '/ai', label: 'AI desk', help: 'Messages, calls and other steps the AI has prepared. You decide.', area: 'patients', icon: 'ai', show: (has, role) => role !== 'security' && ['contact.view', 'admission.manage', 'stay.plan', 'journey.manage'].some(has) },
  { key: 'leaks', href: '/leaks', label: 'Where we lose patients', help: 'Tests, operations and visits that were advised but not done, with the reasons.', area: 'patients', icon: 'leaks', show: any('leak.view') },
  { key: 'find', href: '/people', label: 'Find a patient', help: 'Search by name, mobile number or Health1 ID.', area: 'patients', icon: 'find', show: any('person.view') },
  { key: 'knowledge', href: '/knowledge', label: 'Call scripts and rules', help: 'What to say on a call, hospital rules and how-tos.', area: 'patients', icon: 'scripts', show: all },

  { key: 'leads', href: '/leads', label: 'Enquiries', help: 'Everyone who called, wrote or filled a form.', area: 'before', icon: 'leads', show: any('lead.view') },
  { key: 'appointments', href: '/appointments', label: 'Appointments', help: 'Who is coming, and booking a new time.', area: 'before', icon: 'appointments', show: any('appointment.view') },
  { key: 'opd', href: '/opd', label: 'OPD', help: 'Check patients in, call them, and plan what is next before they leave.', area: 'before', icon: 'opd', show: any('opd.view') },
  { key: 'checkin', href: '/opd/walk-in', label: 'Check in', help: 'Find or add the patient, pick the doctor by the queue, give the token.', area: 'before', icon: 'checkin', show: any('opd.manage') },
  { key: 'tests', href: '/diagnostics', label: 'Tests', help: 'Every lab and radiology test, from advised to patient told.', area: 'before', icon: 'tests', show: any('order.view', 'opd.view') },
  { key: 'surgery', href: '/cases', label: 'Surgery patients', help: 'Everyone advised an operation or admission, and what is still pending.', area: 'before', icon: 'surgery', show: any('case.view') },
  { key: 'insurance', href: '/cashless', label: 'Insurance', help: 'Requests to insurers, and what they answered.', area: 'before', icon: 'insurance', show: any('cashless.view') },
  { key: 'packages', href: '/packages', label: 'Package prices', help: 'What an operation costs, by room.', area: 'before', icon: 'packages', show: any('lead.view', 'case.view', 'opd.view') },
  { key: 'daycare', href: '/daycare', label: 'Day-care', help: 'Chemotherapy, infusions and other chair sessions.', area: 'before', icon: 'daycare', show: any('daycare.view') },
  { key: 'healthchecks', href: '/health-checks', label: 'Health checks', help: 'Check-up packages booked for each day.', area: 'before', icon: 'healthchecks', show: any('appointment.view') },
  { key: 'opinions', href: '/opinions', label: 'Second opinions', help: 'Patients who asked for a second opinion.', area: 'before', icon: 'opinions', show: any('opinion.view') },
  { key: 'inbox', href: '/inbox', label: 'WhatsApp', help: 'Chats with patients.', area: 'before', icon: 'inbox', show: any('inbox.view') },
  { key: 'calls', href: '/calls', label: 'Call log and scores', help: 'Recorded calls, missed calls and call scores.', area: 'before', icon: 'calls', show: any('lead.view', 'call.view_all') },

  { key: 'arrivals', href: '/admissions', label: 'Coming in', help: 'Patients to be admitted today and in the next days.', area: 'stay', icon: 'arrivals', show: any('bed.view') },
  { key: 'beds', href: '/beds', label: 'Beds', help: 'Which bed is free, taken or being cleaned.', area: 'stay', icon: 'beds', show: any('bed.view') },
  { key: 'ward', href: '/inpatients', label: 'Patients in bed', help: 'Everyone admitted now, with today’s plan.', area: 'stay', icon: 'ward', show: any('bed.view') },
  { key: 'rounds', href: '/rounds', label: 'Rounds', help: 'Bedside rounds. Works without internet too.', area: 'stay', icon: 'rounds', show: (has) => has('bed.view') && has('stay.service') },
  { key: 'theatre', href: '/ot', label: 'Theatre', help: 'Today’s operations and where each one is.', area: 'stay', icon: 'theatre', show: any('ot.view') },
  { key: 'discharge', href: '/discharge', label: 'Going home', help: 'Discharge steps, and which desk has each one.', area: 'stay', icon: 'discharge', show: any('bed.view') },
  { key: 'visitors', href: '/visitors', label: 'Visitor gate', help: 'Check a visitor pass at the gate.', area: 'stay', icon: 'visitors', show: any('visitor.scan') },
  { key: 'complaints', href: '/complaints', label: 'Complaints from the wards', help: 'What patients in bed complained about.', area: 'stay', icon: 'complaints', show: any('bed.view') },
  { key: 'grievances', href: '/grievances', label: 'Grievance register', help: 'The NABH register, with time limits.', area: 'stay', icon: 'grievances', show: any('grievance.view') },

  { key: 'followups', href: '/followups', label: 'Follow-ups', help: 'Calls and visits after going home.', area: 'after', icon: 'followups', show: any('followup.view') },
  { key: 'homecare', href: '/home-care', label: 'Home care', help: 'Nurse, physio and equipment at home.', area: 'after', icon: 'homecare', show: any('followup.view', 'discharge.work', 'stay.plan') },
  { key: 'surveys', href: '/surveys', label: 'Feedback', help: 'What patients said about their stay.', area: 'after', icon: 'surveys', show: any('survey.view') },

  { key: 'marketing', href: '/marketing', label: 'Campaigns', help: 'Campaigns, landing pages, spend and reviews.', area: 'growth', icon: 'marketing', show: any('marketing.view') },
  { key: 'network', href: '/network', label: 'Referring doctors', help: 'Doctors and companies who send patients.', area: 'growth', icon: 'network', show: any('network.view', 'network.manage') },
  { key: 'camps', href: '/camps', label: 'Health camps', help: 'Screen people at a camp and see who came.', area: 'growth', icon: 'camps', show: any('camp.screen', 'marketing.view') },
  { key: 'loyalty', href: '/loyalty', label: 'Loyalty cards', help: 'Family cards, points and free visits.', area: 'growth', icon: 'loyalty', show: any('loyalty.view') },
  { key: 'launches', href: '/launches', label: 'New doctor launches', help: 'The steps for a doctor who is joining.', area: 'growth', icon: 'launches', show: any('marketing.view', 'cockpit.view', 'network.view') },
  { key: 'events', href: '/events', label: 'Events', help: 'Conferences: delegates, check-in, badges and certificates.', area: 'growth', icon: 'events', show: any('programme.manage', 'marketing.view', 'cockpit.view') },

  { key: 'cockpit', href: '/cockpit', label: 'Cockpit', help: 'Today’s numbers for each centre and doctor.', area: 'numbers', icon: 'cockpit', show: (has, role) => has('cockpit.view') || role === 'consultant' },
  { key: 'huddle', href: '/huddle', also: '/cockpit/digest', label: 'Daily huddle', help: 'One page for the morning meeting.', area: 'numbers', icon: 'huddle', show: any('cockpit.view') },
  { key: 'reports', href: '/reports', label: 'Reports', help: 'Month by month, with an Excel download.', area: 'numbers', icon: 'reports', show: any('cockpit.view') },
  { key: 'scoreboard', href: '/scoreboard', label: 'Scoreboard', help: 'Work done and done in time.', area: 'numbers', icon: 'scoreboard', show: (_h, role) => role !== 'security' },
  { key: 'board', href: '/board', label: 'Journey board', help: 'Every open journey under its stage, for checking the set-up.', area: 'numbers', icon: 'board', show: any('journey.manage') },
  { key: 'settings', href: '/settings', label: 'Settings', help: 'Staff, doctors, wards, lists and time limits.', area: 'numbers', icon: 'settings', show: any('masters.manage', 'staff.manage', 'journey.manage') },
];

const MANAGER = ['road', 'slipping', 'leaks', 'cockpit', 'find'];
/** The menu of each role, most used first. The first one is the home screen. */
const MENUS: Record<string, string[]> = {
  call_centre_agent: ['work', 'leads', 'appointments', 'find', 'knowledge'],
  call_centre_head: ['work', 'leads', 'appointments', 'leaks', 'find'],
  front_desk: ['work', 'opd', 'appointments', 'tests', 'find'],
  consultant: ['day', 'tests', 'surgery', 'find'],
  patient_coordinator: ['work', 'road', 'slipping', 'surgery', 'find'],
  counsellor: ['work', 'surgery', 'insurance', 'packages', 'find'],
  cashless_desk: ['work', 'insurance', 'surgery', 'find'],
  billing: ['work', 'discharge', 'insurance', 'find'],
  admission_desk: ['work', 'arrivals', 'beds', 'surgery', 'find'],
  room_coordinator: ['work', 'beds', 'arrivals', 'discharge', 'find'],
  nursing_incharge: ['work', 'ward', 'rounds', 'tests', 'discharge'],
  ot_coordinator: ['work', 'theatre', 'surgery', 'find'],
  diagnostics_desk: ['work', 'tests', 'find'],
  pharmacy: ['work', 'discharge', 'find'],
  followup_desk: ['work', 'followups', 'homecare', 'slipping', 'find'],
  security: ['visitors'],
  marketing_head: ['work', 'marketing', 'leads', 'leaks', 'network'],
  unit_head: MANAGER, cmd: MANAGER, medical_director: MANAGER, team_lead: MANAGER,
  app_admin: ['road', 'settings', 'find'],
};

export type Home = 'work' | 'road' | 'day' | 'visitors';
/** What the home address shows for a role. A person linked to a doctor record starts on the doctor's day when working as one. */
export function homeOf(role: string | null, isDoctor: boolean): Home {
  if (role === 'consultant' && isDoctor) return 'day';
  const first = (role && MENUS[role]?.[0]) || 'work';
  return first === 'road' || first === 'visitors' ? first : 'work';
}

export type MenuItem = { key: string; href: string; also: string | null; label: string; short: string; icon: string };
export type Menu = { main: MenuItem[]; more: { key: AreaKey; label: string; screens: Screen[] }[] };

const LABELS: Record<string, Partial<Record<string, string>>> = {
  call_centre_agent: { work: 'Calls to make', knowledge: 'Call scripts' },
  call_centre_head: { work: 'Calls to make' },
  front_desk: { find: 'Find or add a patient' },
};

/** Names that fit under a picture on the bar of a phone. */
const SHORT: Record<string, string> = {
  'Calls to make': 'Calls', 'Command centre': 'Centre', 'Not followed up': 'Late', 'Where we lose patients': 'Losses', 'Find a patient': 'Find', 'Find or add a patient': 'Find', 'Call scripts': 'Scripts', 'Call scripts and rules': 'Scripts',
  'Surgery patients': 'Surgery', 'Patients in bed': 'In bed', 'Package prices': 'Prices', 'Referring doctors': 'Doctors', Appointments: 'Bookings',
};

/** The short menu for a role, and everything else the person may open. */
export function menuFor(role: string | null, has: Has, isDoctor: boolean): Menu {
  const home = homeOf(role, isDoctor);
  const keys = (role && MENUS[role]) || ['work', 'find'];
  const main: MenuItem[] = [];
  for (const key of keys) {
    if (key === 'day') { main.push(home === 'day' ? { key, href: '/', also: null, label: 'My day', short: 'My day', icon: 'day' } : { key: 'work', href: '/', also: '/work', label: 'My work', short: 'My work', icon: 'work' }); continue; }
    const s = SCREENS.find((x) => x.key === key);
    if (!s || !s.show(has, role)) continue;
    const label = (role && LABELS[role]?.[key]) || s.label;
    main.push({ key, href: key === home ? '/' : s.href, also: key === home ? s.href : null, label, short: SHORT[label] ?? label, icon: s.icon });
  }
  const shown = new Set(main.map((m) => m.key));
  const more = AREAS.map((a) => ({ ...a, screens: SCREENS.filter((s) => s.area === a.key && !shown.has(s.key) && s.show(has, role)) })).filter((a) => a.screens.length > 0);
  return { main, more };
}

export type NavItem = { key: string; href: string; label: string; /** For the bar at the bottom of a phone. */ short?: string; icon: string; /** A stop on the patient's line. */ stop?: boolean; also?: string };
export type NavGroup = { key: string; label: string | null; items: NavItem[] };

/** The stops of the line each desk works on. Managers and coordinators see the whole line. */
const LINE_FOR: Record<string, StopKey[]> = {
  call_centre_agent: ['enquiry', 'appointment'], call_centre_head: ['enquiry', 'appointment'], marketing_head: ['enquiry', 'appointment'], front_desk: ['appointment', 'opd', 'tests'],
  consultant: ['opd', 'tests', 'surgery', 'bed', 'theatre', 'home', 'followup'], counsellor: ['surgery', 'insurance', 'theatre'], cashless_desk: ['surgery', 'insurance', 'home'], billing: ['insurance', 'home'],
  admission_desk: ['surgery', 'bed', 'home'], room_coordinator: ['bed', 'theatre', 'home'], nursing_incharge: ['tests', 'bed', 'theatre', 'home', 'followup'], ot_coordinator: ['surgery', 'bed', 'theatre'], diagnostics_desk: ['tests'], pharmacy: ['home'],
  followup_desk: ['home', 'followup'], security: [],
};
const SCREEN_OF: Record<StopKey, string> = { enquiry: 'leads', appointment: 'appointments', opd: 'opd', tests: 'tests', surgery: 'surgery', insurance: 'insurance', bed: 'beds', theatre: 'theatre', home: 'discharge', followup: 'followups' };
/** Desks that work with the patients in the beds, not with the beds. */
const PATIENTS_FIRST = new Set(['consultant', 'nursing_incharge', 'medical_director']);
const TOOLS: Record<string, string[]> = {
  call_centre_agent: ['inbox', 'knowledge', 'packages'], call_centre_head: ['calls', 'inbox', 'knowledge', 'leaks'], front_desk: ['healthchecks', 'daycare', 'packages', 'visitors'], counsellor: ['packages', 'knowledge'], cashless_desk: ['packages'], consultant: ['opinions', 'cockpit'],
  admission_desk: ['arrivals', 'visitors'], room_coordinator: ['arrivals'], nursing_incharge: ['rounds', 'complaints'], patient_coordinator: ['homecare', 'complaints', 'grievances', 'opinions'], followup_desk: ['homecare', 'surveys'], marketing_head: ['marketing', 'network', 'camps', 'leaks', 'events'],
  ot_coordinator: ['arrivals'], diagnostics_desk: ['healthchecks'], billing: ['packages'], app_admin: ['settings', 'board', 'reports'],
};
const BOSS = new Set(['cmd', 'unit_head', 'medical_director', 'team_lead']);

/** The cockpit of a doctor holds only the doctor's own numbers. */
export const nameOf = (s: Screen, role: string | null): string => (s.key === 'cockpit' && role === 'consultant' ? 'My numbers' : s.label);

/** The menu in its groups: where the person starts, the line of the patient, and the tools of the desk. Everything else is under All screens. */
export function navFor(role: string | null, has: Has, isDoctor: boolean): NavGroup[] {
  const home = homeOf(role, isDoctor); const screen = (key: string) => { const s = SCREENS.find((x) => x.key === key); return s && s.show(has, role) ? s : null; }; const boss = Boolean(role && BOSS.has(role));
  const top: NavItem[] = home === 'road' ? [{ key: 'command', href: '/', also: '/road', label: 'Command centre', short: 'Command', icon: 'cockpit' }, { key: 'work', href: '/work', label: 'My work', icon: 'work' }]
    : home === 'day' ? [{ key: 'day', href: '/', label: 'My day', icon: 'day' }, { key: 'work', href: '/work', label: 'My work', icon: 'work' }] : home === 'visitors' ? [{ key: 'visitors', href: '/', also: '/visitors', label: 'Visitor gate', icon: 'visitors' }] : [{ key: 'work', href: '/', also: '/work', label: 'My work', icon: 'work' }];
  if (home === 'work' && screen('road')) top.push({ key: 'command', href: '/road', label: 'Command centre', short: 'Command', icon: 'cockpit' });
  if (role === 'front_desk' && screen('checkin')) top.push({ key: 'checkin', href: '/opd/walk-in', label: 'Check in', icon: 'checkin' });
  if (screen('slipping')) top.push({ key: 'slipping', href: '/slipping', label: 'Not followed up', icon: 'slipping' });
  if (screen('ai')) top.push({ key: 'ai', href: '/ai', label: 'AI desk', icon: 'ai' });
  const line = STOPS.filter((s) => (!role || !LINE_FOR[role] || LINE_FOR[role].includes(s.key)) && screen(s.key === 'bed' && role && PATIENTS_FIRST.has(role) ? 'ward' : SCREEN_OF[s.key]))
    .map((s): NavItem => (s.key === 'bed' ? { key: 'bed', href: role && PATIENTS_FIRST.has(role) ? '/inpatients' : '/beds', also: role && PATIENTS_FIRST.has(role) ? '/beds' : '/inpatients', label: role && PATIENTS_FIRST.has(role) ? 'In bed' : 'Beds', icon: s.icon, stop: true } : { key: s.key, href: s.href, label: s.label, short: s.key === 'appointment' ? 'Bookings' : undefined, icon: s.icon, stop: true }));
  const pick = (keys: string[]) => keys.map(screen).filter((s): s is Screen => Boolean(s)).map((s): NavItem => ({ key: s.key, href: s.href, also: s.also, label: nameOf(s, role), icon: s.icon }));
  const groups: NavGroup[] = [{ key: 'top', label: null, items: top }, { key: 'line', label: 'Patient line', items: line }];
  if (boss) groups.push({ key: 'numbers', label: 'Insight', items: pick(['leaks', 'huddle', 'cockpit', 'reports']) }, { key: 'growth', label: 'Growth and set-up', items: pick(['marketing', 'network', 'grievances', 'settings']) });
  else if (role && TOOLS[role]) groups.push({ key: 'tools', label: 'Tools', items: pick(TOOLS[role]) });
  return groups.filter((g) => g.items.length > 0);
}
