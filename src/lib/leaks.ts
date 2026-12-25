/** The links of the chain where a patient can be lost, in words, for the report "Where we lose patients". */
export type LeakLink = { link: string; total: number; done: number; elsewhere: number; lost: number; open: number; reasons: { name: string; n: number }[] };
export type Part = 'done' | 'elsewhere' | 'lost' | 'open';

export const LEAKS: Record<string, { title: string; done: string; elsewhere: string; lost: string; open: string }> = {
  enquiry: { title: 'Enquiries', done: 'took an appointment', elsewhere: 'went elsewhere', lost: 'closed without coming', open: 'still being called' },
  appointment: { title: 'Appointments', done: 'came', elsewhere: 'went elsewhere', lost: 'did not come', open: 'not marked yet' },
  tests: { title: 'Tests advised', done: 'done here', elsewhere: 'done outside', lost: 'refused', open: 'not done yet' },
  surgery: { title: 'Surgery or admission advised', done: 'admitted here', elsewhere: 'went to another hospital', lost: 'said no', open: 'still deciding' },
  visits: { title: 'Return visits and referrals', done: 'came back', elsewhere: 'went elsewhere', lost: 'not coming', open: 'not come yet' },
  calls: { title: 'Follow-up after going home', done: 'spoken to', elsewhere: 'elsewhere', lost: 'could not be reached', open: 'not called yet' },
};
export const PARTS: Part[] = ['done', 'open', 'lost', 'elsewhere'];
export const PERIODS = [['7', '7 days'], ['30', '30 days'], ['90', '90 days']] as const;

/** Whole percent, never shown as 0 when there is someone, or 100 when somebody is missing. */
export function share(n: number, total: number): number {
  if (total <= 0 || n <= 0) return 0;
  if (n >= total) return 100;
  return Math.min(99, Math.max(1, Math.round((100 * n) / total)));
}
