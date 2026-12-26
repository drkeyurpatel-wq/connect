/** The papers before an admission: what the app sends the papers page, the parts they are shown in, and where each paper is really done. */
export type Paper = {
  id: string; group: string; name: string; role_id: string; desk: string; due_at: string; status: string; note: string | null; done_at: string | null; by: string | null; by_app: boolean; late: boolean; auto: string | null;
};
export type PaperCount = { total: number; ok: number; late: number; stuck: number; desks: { role_id: string; desk: string; n: number; late: number; due_at: string }[] };
export type PapersPage = {
  case: { id: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; practice: boolean; what: string | null; doctor: string | null; planned_on: string | null; lost: boolean; stay_id: string | null; stay: string | null };
  papers: PaperCount | null; items: Paper[]; places: { theatre: string | null; insurance: string | null; call: string | null };
  head?: { id: string; name: string; h1: string | null; age: number | null; sex: string | null; language: string | null }; operation?: { at: string; theatre: string } | null; bed?: string | null;
  can: { work: boolean; view: boolean; case: boolean; theatre: boolean; insure: boolean; bed: boolean; admit: boolean };
};

export const PAPER_GROUPS: [string, string][] = [['identity', 'Identity and papers'], ['money', 'Money'], ['clinical', 'Fit for the operation'], ['consent', 'Consent'], ['theatre', 'Theatre'], ['room', 'Room'], ['instructions', 'Told to the patient']];

/** A paper that ticks itself: what ticks it, in words, and the screen where a person with the right makes that true. */
export type Place = { say: string; verb?: string; href?: string };
export function placeOf(auto: string | null, d: Pick<PapersPage, 'places' | 'can'> & { case: { id: string } }): Place | null {
  const { places: p, can } = d; const id = d.case.id;
  const go = (say: string, ok: boolean, verb: string, href: string | null): Place => (ok && href ? { say, verb, href } : { say });
  switch (auto) {
    case 'COST_ACCEPTED': return go('Ticked when the family agrees to the cost', can.case && can.view, 'Open the cost', `/cases/${id}?tab=cost`);
    case 'PAYER_KNOWN': return go('Ticked when the insurer is picked', can.insure, 'Pick the insurer', p.insurance ? `/cashless/${p.insurance}` : `/cashless/new?case=${id}`);
    case 'APPROVAL_ASKED': return go('Ticked when the request is sent', can.insure, p.insurance ? 'Send the request' : 'Start the request', p.insurance ? `/cashless/${p.insurance}` : `/cashless/new?case=${id}`);
    case 'APPROVAL_RECEIVED': return go('Ticked when the insurer approves', can.insure, p.insurance ? 'Open the request' : 'Start the request', p.insurance ? `/cashless/${p.insurance}` : `/cashless/new?case=${id}`);
    case 'THEATRE_BOOKED': return go('Ticked when the theatre is booked', can.theatre, p.theatre ? 'Move the operation' : 'Book the theatre', p.theatre ? `/ot/${p.theatre}` : `/ot/new?patient=c:${id}`);
    case 'THEATRE_TEAM': return go('Ticked when the surgeon and anaesthetist are on the theatre list', can.theatre, p.theatre ? 'Write the anaesthetist' : 'Book the theatre', p.theatre ? `/ot/${p.theatre}#details` : `/ot/new?patient=c:${id}`);
    case 'IMPLANT_READY': return go('Ticked when the implant is marked ready on the theatre list', can.theatre, p.theatre ? 'Mark it ready' : 'Book the theatre', p.theatre ? `/ot/${p.theatre}#details` : `/ot/new?patient=c:${id}`);
    case 'BED_HELD': return go('Ticked when a bed is kept', can.bed, 'Keep a bed', `/beds/keep/${id}`);
    case 'PATIENT_TOLD': return go('Ticked on the call the day before', can.case || can.admit, 'Call the patient', p.call ? `/do/${p.call}` : null);
    default: return null;
  }
}
