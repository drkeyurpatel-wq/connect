/** One patient in bed, with everything the next shift has to know. As crm.handover gives it. */
export type HandoverRow = {
  id: string; person: string; name: string; h1: string; age: number | null; sex: string | null; bed: string | null; ward_id: string | null; ward: string | null; day: number; days: number | null; goes: string | null; what: string | null; emergency: boolean; doctor: string | null;
  plan: string | null; flags: string[]; operation: { at: string; theatre: string; status: string; what: string | null } | null; tests: { name: string; status: string; critical: boolean | null }[]; asked: string[]; insurer: { kind: string; status: string } | null; leaving: boolean;
  work: { title: string; desk: string | null; late: boolean }[];
};
export type Handover = { at: string; rows: HandoverRow[]; wards: { id: string; name: string; n: number }[] };
export const HO_VIEWS = [['all', 'Everybody'], ['look', 'Needs a look'], ['ot', 'Operation'], ['home', 'Going home']] as const;
export type HoView = (typeof HO_VIEWS)[number][0];

/** What cannot be handed over without a word: no plan, a late piece of work, a critical report, a flag, or a day for going home that has passed. */
export const needsLook = (r: HandoverRow, today: string): boolean => !r.plan || r.work.some((w) => w.late) || r.tests.some((t) => t.critical) || r.flags.length > 0 || !r.goes || r.goes < today;
export const inView = (r: HandoverRow, v: HoView, today: string): boolean => (v === 'look' ? needsLook(r, today) : v === 'ot' ? Boolean(r.operation) && r.operation!.status !== 'out' : v === 'home' ? r.leaving || r.goes === today : true);
export const INSURER_SAY: Record<string, string> = { to_send: 'Insurance request not sent yet', sent: 'The insurer has not answered', query: 'The insurer has a question', refused: 'The insurer said no' };
export const OT_SAY: Record<string, string> = { booked: 'Operation', sent_for: 'Sent for, operation', in_ot: 'In theatre now', anaesthesia: 'In theatre now', started: 'In theatre now', ended: 'In theatre now', out: 'Operation done' };
