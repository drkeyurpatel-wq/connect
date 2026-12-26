import { formatRupeesShort } from './format';
import { partOf, sumBy } from './num-table';

/** One campaign, source, speciality or hospital, as crm.campaigns counts it. Amounts in paise. */
export type CampaignRow = {
  key: string; name: string; sub: string | null; place: string | null; kind: string | null; active: boolean | null; budget: number | null; leads: number; spoken: number; booked: number; came: number; advised: number; admitted: number; /** Those of campaigns that cost money in these days: what one of them cost is counted from them alone. */ paid_leads: number; paid_admitted: number;
  value: number | null; paid_value: number | null; leads_before: number; admitted_before: number; spend: number | null; opened: number | null;
};
export type CampaignTotals = { leads?: number; spoken?: number; booked?: number; came?: number; advised?: number; admitted?: number; /** Booked, and the day of the visit is still ahead. */ coming?: number; paid_leads?: number; paid_admitted?: number; value?: number | null; spend: number | null; opened: number };
export type CampaignData = { from: string; to: string; before_from: string; before_to: string; by: By; money: boolean; /** All hospitals together. */ whole: boolean; /** Everything ever spent, when only one campaign is asked for. */ ever: number | null; all: { now: CampaignTotals | null; before: CampaignTotals | null }; rows: CampaignRow[]; days: [string, number, number][] };
export type By = 'campaign' | 'source' | 'speciality' | 'hospital';
export const BY: [By, string][] = [['campaign', 'Campaign'], ['source', 'Where from'], ['speciality', 'Speciality'], ['hospital', 'Hospital']];
export const isBy = (v: string | undefined): v is By => BY.some(([k]) => k === v);

export const STEPS: [step: string, label: string, title: string][] = [
  ['leads', 'All', 'Enquiries'], ['silent', 'Never reached', 'Never reached by phone'], ['spoken', 'Spoken to', 'Spoken to'], ['unbooked', 'Not booked', 'Spoken to, no visit booked'], ['booked', 'Booked', 'Booked a visit'], ['absent', 'Did not come', 'Booked, but did not come'],
  ['came', 'Came', 'Came to the OPD'], ['advised', 'Advised', 'Surgery or admission advised'], ['undecided', 'Not admitted yet', 'Advised, not admitted yet'], ['admitted', 'Admitted', 'Admitted'],
];
export const stepOf = (v: string | undefined) => STEPS.find(([k]) => k === v) ?? STEPS[0];
/** How far a patient of a campaign got. */
export const REACHED: Record<string, { label: string; tone?: 'good' | 'warn' | 'bad' }> = { admitted: { label: 'Admitted', tone: 'good' }, advised: { label: 'Surgery advised', tone: 'good' }, came: { label: 'Came to the OPD', tone: 'good' }, booked: { label: 'Booked' }, spoken: { label: 'Spoken to' }, silent: { label: 'Never reached', tone: 'bad' } };
export type CampaignPatient = { id: string; pid: string; name: string; h1: string; age: number | null; sex: string | null; what: string | null; at: string; source: string | null; place: string; with: string | null; /** Calls made. */ tries: number; /** A visit is booked and still ahead. */ coming: boolean; reached: string; reached_at: string | null; /** Why the enquiry was closed before the patient came. */ lost: string | null };
export type CampaignPatients = { from: string; to: string; step: string; found: number; page: number; size: number; campaign: string | null; name: string | null; rows: CampaignPatient[] };

/** What one patient cost: nothing when nothing was spent or nobody came of it. */
export const each = (spend: number | null | undefined, n: number | undefined): number | null => (spend && n ? Math.round(spend / n) : null);
/** What came back for one rupee spent, from the estimates of those admitted. */
export const back = (value: number | null | undefined, spend: number | null | undefined): number | null => (value && spend ? Math.round((10 * value) / spend) / 10 : null);
/** The days before are only compared when they are of the same size: not a full month with the first week of an app. */
export const fairBefore = (now: CampaignTotals | null, before: CampaignTotals | null): CampaignTotals | null => ((now?.leads ?? 0) < 4 * (before?.leads ?? 0) ? before : null);

export type RoadStep = { step: string; label: string; n: number; /** Of the step before. */ part: number | null; lost?: { step: string; n: number; words: string }; more?: string };
/** From the enquiry to the bed: how many got how far, and how many stopped where. */
export function roadOf(t: CampaignTotals | null): RoadStep[] {
  const [leads, spoken, booked, came, advised, admitted, coming] = [t?.leads, t?.spoken, t?.booked, t?.came, t?.advised, t?.admitted, t?.coming].map((v) => v ?? 0);
  return [
    { step: 'leads', label: 'Enquiries', n: leads, part: null }, { step: 'spoken', label: 'Spoken to', n: spoken, part: partOf(spoken, leads), lost: { step: 'silent', n: leads - spoken, words: 'never reached' } },
    { step: 'booked', label: 'Booked a visit', n: booked, part: partOf(booked, spoken), lost: { step: 'unbooked', n: spoken - booked, words: 'not booked' } },
    { step: 'came', label: 'Came to the OPD', n: came, part: partOf(came, booked), lost: { step: 'absent', n: booked - came - coming, words: 'did not come' }, more: coming > 0 ? `${coming.toLocaleString('en-IN')} still to come` : undefined },
    { step: 'advised', label: 'Surgery advised', n: advised, part: partOf(advised, came) }, { step: 'admitted', label: 'Admitted', n: admitted, part: partOf(admitted, advised), lost: { step: 'undecided', n: advised - admitted, words: 'not admitted yet' } },
  ];
}

export type Finding = { key: string; name: string; good: boolean; says: string; why: string; step: string; weight: number };
/**
 * What a marketing head should look at, from our own numbers and simple rules: money without an admission, money that costs far more than the
 * others, money that works best, and enquiries lost on the phone, which no campaign can mend. The heaviest first.
 */
export function standsOut(rows: CampaignRow[]): Finding[] {
  const paid = rows.filter((r) => (r.spend ?? 0) > 0); const mean = each(sumBy(paid, (r) => r.spend), sumBy(paid, (r) => r.paid_admitted)); const reach = partOf(sumBy(rows, (r) => r.spoken), sumBy(rows, (r) => r.leads)) ?? 0; const comes = partOf(sumBy(rows, (r) => r.came), sumBy(rows, (r) => r.spoken)) ?? 0;
  const out: Finding[] = []; const add = (r: CampaignRow, f: Omit<Finding, 'key' | 'name'>) => out.push({ key: r.key, name: r.name, ...f }); const money = (v: number | null) => formatRupeesShort(v ?? 0);
  for (const r of paid) {
    const one = each(r.spend, r.admitted); const spent = r.spend ?? 0;
    if (r.leads === 0) add(r, { good: false, says: `${money(spent)} spent, not one enquiry`, why: 'Check that the ad runs and that its link works.', step: 'leads', weight: spent * 2 });
    else if (r.admitted === 0 && spent >= 2_000_000 && mean !== null && spent >= mean) add(r, { good: false, says: `${money(spent)} spent, no admission yet`, why: `${r.leads} enquiries, ${r.came} came to the OPD. Read them before spending more.`, step: 'leads', weight: spent });
    else if (one !== null && mean !== null && one >= mean * 2 && spent >= 2_000_000) add(r, { good: false, says: `${money(one)} for one admission, ${Math.round(one / mean)} times the usual`, why: 'Change the message or the people it is shown to.', step: 'admitted', weight: spent - mean * r.admitted });
  }
  const best = paid.filter((r) => r.admitted >= 3 && mean !== null).sort((a, b) => (each(a.spend, a.admitted) ?? 0) - (each(b.spend, b.admitted) ?? 0))[0];
  if (best && mean !== null && (each(best.spend, best.admitted) ?? mean) <= mean * 0.7) add(best, { good: true, says: `${money(each(best.spend, best.admitted))} for one admission, the best of all`, why: 'Worth more money before the others.', step: 'admitted', weight: mean * best.admitted });
  for (const r of rows.filter((x) => x.leads >= 30)) {
    const got = partOf(r.spoken, r.leads) ?? 0; const came = partOf(r.came, r.spoken) ?? 0; const lost = r.leads - r.spoken;
    if (got <= reach - 5 || got < 70) add(r, { good: false, says: `${lost} of ${r.leads} never reached by phone`, why: 'The calls lose them, not the campaign: call sooner and more than once.', step: 'silent', weight: lost * 150_000 });
    else if (came <= comes * 0.6) add(r, { good: false, says: `Only ${came}% of those spoken to came`, why: `Usual is ${comes}%. The message may promise something else than the OPD gives.`, step: 'spoken', weight: (r.spoken * (comes - came) * 1_500) });
  }
  return out.sort((a, b) => b.weight - a.weight).slice(0, 6);
}
