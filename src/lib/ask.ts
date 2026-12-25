import { NO_FILTER, PAYER, place, plain, stageLabel, stopOf, writeParams, type ListKey, type QueueParams, type StopKey } from './line';

/**
 * A question in plain words turned into a list: "late surgery patients in Vastral", "Dr Mehta tests not done", "PMJAY waiting for approval over 3 days".
 * It only picks filters that the lists already have, so an answer is always a list of patients the person may see, never a guess.
 */
export type Named = { id: string; name: string };
export type AskNames = { hospitals: Named[]; doctors: Named[]; specialities: Named[]; stops: string[] };
/** `words` are fixed words that can be translated; `facts` are names and numbers. */
export type Asked = { list: ListKey; params: QueueParams; centre: string | null; words: string[]; facts: string[]; href: string };

const STOP: [StopKey, RegExp][] = [
  ['appointment', /\b(appointments?|bookings?)\b/], ['insurance', /\b(insurance (approvals?|requests?)|insurers?|pre-?auths?|pre-?authori[sz]ations?|cashless|tpas?|approvals?)\b/], ['followup', /\b(follow-?\s?ups?|recovery|recovering|after (going home|surgery|discharge)|post-?\s?op\w*|check-?\s?ups?)\b/],
  ['home', /\b(going home|discharges?|to be discharged|leaving)\b/], ['theatre', /\b(theat(?:re|er)s?|ot list|in ot)\b/], ['tests', /\b(tests?|scans?|reports?|labs?|investigations?|imaging)\b/], ['surgery', /\b(surger(?:y|ies)|operations?|surgical|advised admission|admission advised)\b/],
  ['bed', /\b(in ?patients?|admitted|in (?:a )?bed|in the wards?|wards?)\b/], ['opd', /\b(opd|out ?patients?|clinic)\b/], ['enquiry', /\b(enquir(?:y|ies)|inquir(?:y|ies)|leads?|callers?)\b/],
];
/** A test or scan by its short name says which list is meant and is kept as the search word. */
const TEST_NAME = /\b(mri|ct scan|ct|x-?rays?|echo|ecg|tmt|sonography|ultrasound|usg|hba1c|cbc|pap smear|mammograph?y|endoscopy|biopsy)\b/;
const STAGE: Partial<Record<StopKey, [string, RegExp][]>> = {
  enquiry: [['trying', /\b(no answer|not answer(?:ed|ing)|not pick(?:ed|ing)( up)?)\b/], ['new', /\b(not called( yet)?|never called|new)\b/], ['spoke', /\b(not booked|spoke( to us)?|did ?n[o']t book)\b/], ['later', /\b(call ?back( later)?)\b/]],
  appointment: [['booked', /\b(not confirmed|unconfirmed|to confirm)\b/], ['confirmed', /\b(confirmed)\b/], ['missed', /\b(did ?n[o']t come|no-?\s?shows?|missed)\b/]],
  opd: [['waiting', /\b(waiting)\b/], ['with_doctor', /\b(with the doctor|inside)\b/], ['opinion', /\b(second opinions?)\b/]],
  tests: [['report', /\b(reports? (?:awaited|pending|not ready)|waiting for (?:the )?reports?|results? awaited)\b/], ['doctor', /\b((?:not )?seen by (?:the )?doctor|doctor to see|not seen)\b/], ['tell', /\b(not told|to tell|tell the patient)\b/], ['no_plan,planned,to_do', /\b(not done|un ?done|still open|pending|advised)\b/]],
  surgery: [['advised', /\b(cost not told|no estimates?|without (?:an? )?estimates?)\b/], ['advised,told,missed', /\b(no dates?|without (?:a )?dates?|not booked|un ?dated)\b/], ['told', /\b(thinking|comparing|undecided|not decided|deciding|cost told)\b/], ['ready', /\b(ready)\b/], ['dated', /\b(date fixed|dated|booked|planned)\b/], ['missed', /\b(did ?n[o']t come( in)?|no-?\s?shows?|missed)\b/]],
  insurance: [['to_send', /\b(not sent|to send|unsent)\b/], ['query', /\b(quer(?:y|ies)|questions?|asks?|asked)\b/], ['sent', /\b(waiting|pending|with (?:the )?insurers?|sent|not answered)\b/]],
  bed: [['arrived', /\b(no bed|without (?:a )?bed|waiting for (?:a )?bed|arrived)\b/], ['chair', /\b(day-?\s?care|chemo\w*|dialysis)\b/]],
  theatre: [['redate', /\b(new date|cancelled|postponed)\b/], ['in_theatre', /\b(running|now|in theat(?:re|er))\b/]],
  home: [['ready', /\b(ready)\b/], ['going', /\b(steps?|under way|in progress)\b/]],
  followup: [['unreached', /\b(not reached|unreached|no answer)\b/], ['problem', /\b(problems?|pain|worr(?:y|ied)|complications?)\b/], ['visit', /\b(visits?)\b/], ['call', /\b(calls?)\b/], ['homecare', /\b(home ?care)\b/]],
};
const PAY: [string, RegExp][] = [['pmjay', /\b(pmjay|ayushman|ma card|ma yojana)\b/], ['cash', /\b(self-?\s?pay\w*|cash)\b/], ['corporate', /\b(corporate|company)\b/], ['other_scheme', /\b(cghs|esic|echs|government scheme)\b/], ['insurance', /\b(insured|with insurance|insurance)\b/]];
const VIEW: [string, RegExp][] = [['late', /\b(late|over ?due|delayed|behind)\b/], ['high', /\b(high(?:est)? risk|at risk|risky|(?:about|likely) to (?:be )?los[et]|losing)\b/], ['nobody', /\b(no ?body has|no owner|un ?assigned|no desk)\b/], ['me', /\b(my|mine|i have)\b/]];
const SPECIALITY: [RegExp, RegExp][] = [[/\b(ortho\w*|bones?|joints?)\b/, /ortho|joint/i], [/\b(cardi\w*|heart)\b/, /cardi/i], [/\b(gyn\w*|obstet\w*|women)\b/, /gyn|obst/i], [/\b(neuro\w*|brain|stroke)\b/, /neuro/i], [/\b(uro\w*|kidney)\b/, /uro|neph/i], [/\b(onco\w*|cancer)\b/, /onco/i], [/\b(ent)\b/, /^ent|ear/i], [/\b(paed\w*|pediat\w*|child\w*)\b/, /paed|pedia/i], [/\b(gastro\w*)\b/, /gastro/i], [/\b(spine)\b/, /spin/i]];
const SMALL = new Set('a an and any all are as at be been by can did do does doing done find for from get give has have having he her his how i in is it its list look many me need needs of on or our out over patient patients people person please she show since still than that the their them then there these they this those to too today until up us was we were what when where which who whom whose will with without yet not no nobody one called call called spoken spoken contacted talked open waiting more days day weeks week hours hour named about whats who\'s'.split(' '));
const NUMBER: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 };

/** The lists a question may mean. More than one only when several doctors carry the name that was typed. */
export function ask(text: string, n: AskNames): Asked[] {
  const one = read(text, n, null); if (!one) return [];
  return one.doubt ? one.doubt.slice(0, 4).map((d) => read(text, n, d.id)?.asked).filter((x): x is Asked => Boolean(x)) : [one.asked];
}
function read(text: string, n: AskNames, sure: string | null): { asked: Asked; doubt?: Named[] } | null {
  let s = ` ${text.toLowerCase().replace(/[’`]/g, "'").replace(/[?!.,;:"]/g, ' ').replace(/\s+/g, ' ').trim()} `; const words: string[] = []; const facts: string[] = [];
  const take = (re: RegExp) => { const m = s.match(re); if (!m) return null; s = s.replace(re, ' ').replace(/\s+/g, ' '); return m; };
  const p: QueueParams = { ...NO_FILTER }; let list: ListKey | null = null; let centre: string | null = null;

  for (const h of n.hospitals) { const name = place(h.name).toLowerCase(); if (name && take(new RegExp(`\\b(?:health1 )?${name}\\b`))) { centre = h.id; facts.push(place(h.name)); break; } }
  const quiet = take(/\b(?:for|since|over|more than|in)? ?(?:the )?(?:last |past )?(\d{1,3}|a|an|one|two|three|four|five|six|seven|ten) (day|week)s?\b/);
  if (quiet) p.quiet = String(Math.min(180, (NUMBER[quiet[1]] ?? Number(quiet[1])) * (quiet[2] === 'week' ? 7 : 1)));
  const day = take(/\b(today|tomorrow|this week|next week|coming week)\b/); if (day) p.day = day[1] === 'today' ? 'today' : day[1] === 'tomorrow' ? 'tomorrow' : 'week';
  for (const [k, re] of VIEW) if (take(re)) { p.view = k; break; }

  const named = s.match(TEST_NAME); if (named) { list = 'tests'; p.q = named[0].trim(); s = s.replace(TEST_NAME, ' '); }
  for (const [k, re] of STOP) { if (list && list !== k) continue; if (re.test(s)) { list = k; break; } }
  if (list) { for (const [k, re] of STAGE[list as StopKey] ?? []) if (take(re)) { p.stage = k; break; } const re = STOP.find(([k]) => k === list)?.[1]; if (re) while (take(re)) { /* the stop may be named twice */ } }
  for (const [k, re] of PAY) if (take(re)) { if (k === 'insurance' && !list) list = 'insurance'; else p.payer = k; break; }

  const dr = s.match(/\b(?:dr|doctor|doctors)\s+([a-z]+)(?:\s+([a-z]+))?/); const parts = (d: Named) => plain(d.name).toLowerCase().replace(/^dr\.? /, '').split(' '); const words2 = s.trim().split(' ');
  const full = n.doctors.filter((d) => { const x = parts(d); return x.length > 1 && s.includes(` ${x.join(' ')} `); }); const near = dr ? n.doctors.filter((d) => parts(d).includes(dr[1]) || parts(d).includes(dr[1].replace(/'?s$/, ''))) : n.doctors.filter((d) => words2.some((w) => w.length > 3 && parts(d).at(-1) === w.replace(/'s$/, '')));
  const who = (sure ? n.doctors.find((d) => d.id === sure) : null) ?? full[0] ?? (near.length === 1 ? near[0] : null); const doubt = !who && near.length > 1 ? near : undefined; if (who) { p.doctor = who.id; facts.push(plain(who.name)); for (const x of parts(who)) s = s.replace(new RegExp(`\\b${x}(?:'s)?\\b`), ' '); s = s.replace(/\b(dr|doctor)\b/, ' '); }
  for (const [re, name] of SPECIALITY) { const sp = n.specialities.find((x) => name.test(x.name)); if (sp && take(re)) { p.speciality = sp.id; words.push(sp.name); break; } }
  if (!p.speciality) for (const sp of n.specialities) if (sp.name.length > 3 && take(new RegExp(`\\b${sp.name.toLowerCase().replace(/[^a-z ]/g, '.')}\\b`))) { p.speciality = sp.id; words.push(sp.name); break; }

  const rest = s.trim().split(' ').filter((w) => w && !SMALL.has(w) && !/^\d$/.test(w)); const known = list || p.view || p.payer || p.quiet || p.day || p.doctor || p.speciality;
  if (!known) return null;
  if (!p.q && rest.length > 0 && rest.length <= 3) p.q = rest.join(' '); else if (!p.q && rest.length > 3) return null;
  if (!list) { if (p.view === 'high') { list = 'risk'; p.view = ''; } else if (p.view === 'late' || p.view === 'nobody') { list = 'late'; if (p.view === 'late') p.view = ''; } else if (p.view === 'me') { list = 'mine'; p.view = ''; } else if (p.payer && !p.doctor) list = 'surgery'; else list = 'late'; }
  const stop = stopOf(list); if (stop && !n.stops.includes(stop.key)) return null;

  return { asked: inWords(list, p, centre, words, facts), doubt };
}

/** A list and its filters as the small labels a person reads, and the address of the list. */
export function inWords(list: ListKey, p: QueueParams, centre: string | null, words: string[] = [], facts: string[] = []): Asked {
  const stop = stopOf(list); const stages = p.stage ? p.stage.split(',') : [];
  return { list, params: p, centre, href: hrefOf(list, p),
    words: [stop ? stop.label : list === 'risk' ? 'High risk' : list === 'mine' ? 'My work' : 'Not followed up', ...(stop && stages.length > 0 ? [stages.length > 1 ? (list === 'tests' ? 'Not done yet' : 'No date yet') : stageLabel(stop.key, stages[0])] : []),
      ...(p.view === 'late' ? ['Late'] : p.view === 'high' ? ['High risk'] : p.view === 'nobody' ? ['Nobody has it'] : p.view === 'me' ? ['With me'] : []), ...(p.payer ? [PAYER[p.payer]] : []), ...(p.day === 'today' ? ['Today'] : p.day === 'tomorrow' ? ['Tomorrow'] : p.day === 'week' ? ['Next 7 days'] : p.day === 'past' ? ['Before today'] : []), ...words],
    facts: [...facts, ...(p.quiet ? [`${p.quiet} days`] : []), ...(p.q ? [`“${p.q}”`] : [])] };
}

/** Where a list lives, with its filters. OPD and theatre open as boards, so their lists are asked for. */
export function hrefOf(list: ListKey, p: QueueParams): string {
  const at = list === 'mine' ? '/work' : list === 'late' || list === 'risk' ? '/slipping' : stopOf(list)?.href ?? '/slipping';
  return at + writeParams(p, list === 'risk' ? { by: 'risk' } : list === 'opd' || list === 'theatre' ? { list: '1' } : {});
}
/** Examples under the empty search box, only for lists the person has. */
export const EXAMPLES: { q: string; stop?: StopKey }[] = [
  { q: 'Surgery patients with no date, quiet for 5 days', stop: 'surgery' }, { q: 'Tests not done, late', stop: 'tests' }, { q: 'Enquiries with no answer', stop: 'enquiry' }, { q: 'Appointments not confirmed tomorrow', stop: 'appointment' },
  { q: 'Insurance waiting over 2 days', stop: 'insurance' }, { q: 'Going home today', stop: 'home' }, { q: 'Follow-up not reached', stop: 'followup' }, { q: 'Knee surgery at high risk', stop: 'surgery' },
];
