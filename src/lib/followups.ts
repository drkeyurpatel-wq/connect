/** What came out of a follow-up, in plain words. */
export const FOLLOWUP_SAID: Record<string, string> = { fine: 'All fine', concern: 'Has a problem', no_answer: 'No answer', booked: 'Visit booked', declined: 'Not coming' };

type Said = { kind?: string | null; status: string; outcome: string | null; visit_on?: string | null; done_at?: string | null };
/** A visit the doctor asked for, and the patient was here: closed on the day of the visit, not only booked for another one. */
export const cameFor = (r: Said): boolean => r.kind === 'visit' && r.status === 'done' && Boolean(r.visit_on && r.done_at) && (r.visit_on as string) <= new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(r.done_at as string));
/** What became of a call or a visit, in words. */
export const followupSaid = (r: Said): string => r.status === 'due' ? (r.outcome === 'booked' ? 'Visit booked' : 'Not done yet') : r.status === 'missed' ? 'Not reached after 3 tries' : r.status === 'cancelled' ? 'Not coming' : cameFor(r) ? 'Came' : FOLLOWUP_SAID[r.outcome ?? ''] ?? 'Closed';
