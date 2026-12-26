/**
 * The right each screen asks for, by the start of its address (the longest one that fits counts). A link to a screen that the
 * person's role cannot open is not offered; the screens themselves and the database check the same rights again.
 */
const NEEDS: Record<string, string[]> = {
  '/cases': ['case.view'], '/cases/*': ['case.view', 'checklist.work', 'cashless.view'], '/cases/lost': ['case.view'], '/cases/*/checklist': ['checklist.work', 'case.view'], '/cases/checklist': ['checklist.work', 'case.view'],
  '/ot': ['ot.view'], '/ot/new': ['ot.manage'],
  '/inpatients': ['bed.view'], '/discharge': ['bed.view'], '/beds': ['bed.view'], '/admissions': ['bed.view'], '/admissions/direct': ['admission.manage'], '/complaints': ['bed.view'], '/requests': ['bed.view'],
  '/cashless': ['cashless.view'], '/cashless/new': ['cashless.manage'],
  '/opd': ['opd.view'], '/opd/walk-in': ['opd.manage'], '/diagnostics': ['order.view', 'opd.view'],
  '/leads': ['lead.view'], '/leads/new': ['lead.work'], '/leads/import': ['lead.import'], '/appointments': ['appointment.view'], '/appointments/new': ['appointment.manage'],
  '/followups': ['followup.view'], '/people': ['person.view'], '/daycare': ['daycare.view'], '/health-checks': ['appointment.view'], '/opinions': ['opinion.view'], '/inbox': ['inbox.view'],
  '/loyalty': ['loyalty.view'], '/grievances': ['grievance.view'], '/marketing': ['marketing.view'], '/visitors': ['visitor.scan'], '/surveys': ['survey.view'], '/leaks': ['leak.view'], '/road': ['line.view'], '/slipping': ['line.view'],
};
const RULES = Object.entries(NEEDS).map(([path, any]) => ({ parts: path.split('/').filter(Boolean), any })).sort((a, b) => b.parts.length - a.parts.length);

/** True when the person may open this address, or when no rule speaks about it. */
export function mayOpen(href: string, has: (permission: string) => boolean): boolean {
  const parts = href.split(/[?#]/)[0].split('/').filter(Boolean);
  const rule = RULES.find((r) => r.parts.length <= parts.length && r.parts.every((p, i) => p === '*' || p === parts[i]));
  return !rule || rule.any.some(has);
}
