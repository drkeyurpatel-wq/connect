/**
 * The right each screen asks for, by the start of its address (the longest one that fits counts). A link to a screen that the
 * person's role cannot open is not offered; the screens themselves and the database check the same rights again.
 * Several rights beside each other: one of them is enough. Rights in a list of their own: all of them are needed.
 * A test compares this list with the door of every page, so the two cannot drift apart.
 */
type Need = string | string[];
/** The page itself decides, for example a doctor's own numbers. */
const ANYONE = '*';
const RUN_EVENT: Need[] = ['programme.manage']; const NET: Need[] = ['network.view', 'network.manage']; const CARE: Need[] = ['followup.view', 'discharge.work', 'stay.plan'];
const NEEDS: Record<string, Need[]> = {
  '/cases': ['case.view'], '/cases/*': ['case.view', 'checklist.work', 'cashless.view'], '/cases/lost': ['case.view'], '/cases/*/checklist': ['checklist.work', 'case.view'], '/cases/checklist': ['checklist.work', 'case.view'],
  '/ot': ['ot.view'], '/ot/new': ['ot.manage'],
  '/inpatients': ['bed.view'], '/discharge': ['bed.view'], '/beds': ['bed.view'], '/beds/keep': ['bed.manage'], '/admissions': ['bed.view'], '/admissions/direct': ['admission.manage'], '/complaints': ['bed.view'], '/requests': ['bed.view'], '/rounds': ['stay.service'],
  '/cashless': ['cashless.view'], '/cashless/new': ['cashless.manage'],
  '/opd': ['opd.view'], '/opd/walk-in': ['opd.manage'], '/diagnostics': ['order.view', 'opd.view'], '/packages': ['lead.view', 'case.view', 'opd.view'], '/packages/import': ['masters.manage'],
  '/leads': ['lead.view'], '/leads/new': ['lead.work'], '/leads/import': ['lead.import'], '/appointments': ['appointment.view'], '/appointments/new': ['appointment.manage'],
  '/calls': ['lead.view', 'call.view_all'], '/calls/import': ['call.import'], '/calls/recordings': ['call.import'],
  '/followups': ['followup.view'], '/people': ['person.view'], '/people/new': [['person.edit', 'contact.view']], '/people/*/edit': ['person.edit'], '/daycare': ['daycare.view'], '/daycare/new': ['daycare.manage'],
  '/health-checks': ['appointment.view'], '/health-checks/new': ['appointment.manage'], '/opinions': ['opinion.view'], '/opinions/new': ['opinion.manage'], '/inbox': ['inbox.view'],
  '/home-care': CARE, '/home-care/new': ['discharge.work', 'followup.work', 'stay.plan', 'admission.manage'],
  '/loyalty': ['loyalty.view'], '/loyalty/new': ['loyalty.manage'], '/grievances': ['grievance.view'], '/grievances/new': ['grievance.manage'], '/visitors': ['visitor.scan'],
  '/surveys': ['survey.view'], '/surveys/*': ['survey.view', 'survey.take'], '/surveys/new': ['survey.take'], '/leaks': ['leak.view'], '/road': ['line.view'], '/slipping': ['line.view'],
  '/marketing': ['marketing.view'], '/marketing/new': ['marketing.manage'], '/marketing/leads': [['marketing.view', 'lead.view']], '/marketing/pages': ['marketing.view', 'marketing.manage'], '/marketing/pages/new': ['marketing.manage'], '/marketing/pages/*/block': ['marketing.manage'],
  '/marketing/reviews': ['marketing.view', 'survey.view', 'review.reply', 'marketing.manage'], '/marketing/reviews/new': ['review.reply', 'marketing.manage'],
  '/network': NET, '/network/referrers/new': ['network.manage'], '/network/referrers/*/edit': ['network.manage'], '/network/accounts/new': ['network.manage'], '/network/accounts/*/edit': ['network.manage'],
  '/camps': ['camp.screen', 'marketing.view'], '/launches': ['marketing.view', 'cockpit.view', 'network.view'], '/launches/new': ['marketing.manage', 'cockpit.view'],
  '/events/new': RUN_EVENT, '/events/*/edit': RUN_EVENT, '/events/*/scan': RUN_EVENT, '/events/*/row': RUN_EVENT, '/events/*/delegates/new': RUN_EVENT, '/events/*/badges': RUN_EVENT,
  '/cockpit': ['cockpit.view'], '/cockpit/list': [ANYONE], '/cockpit/consultants': ['cockpit.view'], '/cockpit/consultants/*': [ANYONE], '/huddle': ['cockpit.view'], '/reports': ['cockpit.view'], '/board': ['journey.manage'],
  '/settings': ['masters.manage', 'staff.manage', 'journey.manage', 'call.scorecard'], '/settings/*': ['masters.manage'], '/settings/audit': ['audit.view'], '/settings/scorecard': ['call.scorecard'], '/settings/ready': ['masters.manage', 'staff.manage'],
  // The lists in Settings that ask for another right than the rest. A test compares them with the lists themselves.
  ...Object.fromEntries(['staff', 'staff-roles'].map((k) => [`/settings/${k}`, ['staff.manage']])),
  ...Object.fromEntries(['target-times', 'escalation-levels', 'task-types', 'journeys', 'stages', 'stage-rules', 'automation-rules', 'checklists', 'checklist-items'].map((k) => [`/settings/${k}`, ['journey.manage']])),
};
const RULES = Object.entries(NEEDS).map(([path, any]) => ({ parts: path.split('/').filter(Boolean), any })).sort((a, b) => b.parts.length - a.parts.length || a.parts.filter((p) => p === '*').length - b.parts.filter((p) => p === '*').length);

/** True when the person may open this address, or when no rule speaks about it. */
export function mayOpen(href: string, has: (permission: string) => boolean): boolean {
  const parts = href.split(/[?#]/)[0].split('/').filter(Boolean);
  const rule = RULES.find((r) => r.parts.length <= parts.length && r.parts.every((p, i) => p === '*' || p === parts[i]));
  return !rule || rule.any.some((n) => (Array.isArray(n) ? n.every(has) : n === ANYONE || has(n)));
}
/** The addresses that have a rule, for the test. */
export const RULED = Object.keys(NEEDS);
/** The rights one address asks for, for the test. */
export const needsOf = (path: string): string[] => (NEEDS[path] ?? []).flat().filter((n) => n !== ANYONE);
