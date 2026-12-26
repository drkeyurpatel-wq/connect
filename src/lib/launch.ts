/** Where a launch step's "Open" link goes. */
export function launchLink(hint: string | null, consultantId: string): { href: string; label: string } | null {
  switch (hint) {
    case 'consultant': return { href: `/settings/consultants/${consultantId}`, label: 'Open the doctor\'s details' };
    case 'landing': return { href: '/marketing/pages', label: 'Open landing pages' };
    case 'campaign': return { href: '/marketing/new', label: 'Start a campaign' };
    case 'network': return { href: '/network', label: 'Open referring doctors' };
    case 'camp': return { href: '/camps', label: 'Open health camps' };
    case 'scorecard': return { href: '#scorecard', label: 'See the scorecard' };
    default: return null;
  }
}

/** How a step stands against today (YYYY-MM-DD). */
export function stepState(dueOn: string, doneAt: string | null, today: string): 'done' | 'late' | 'today' | 'later' {
  if (doneAt) return 'done';
  if (dueOn < today) return 'late';
  return dueOn === today ? 'today' : 'later';
}

export const SCORE_ROWS: [string, string][] = [
  ['appointments', 'Appointments booked'], ['opd_visits', 'OPD visits'], ['advised', 'Advised admission'],
  ['admitted', 'Admitted'], ['theatre', 'Theatre cases'], ['referred', 'Sent by referring doctors'],
];

/** How far away the joining day is, or which day of the first 90 it is. */
export function since(joiningOn: string, today: string): string {
  const n = Math.round((Date.parse(today) - Date.parse(joiningOn)) / 86_400_000);
  if (n < 0) return n === -1 ? 'tomorrow' : `in ${-n} days`;
  return n < 90 ? `day ${n + 1} of 90` : 'more than 90 days ago';
}
