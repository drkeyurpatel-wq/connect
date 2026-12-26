/** Is a hospital ready for its first patient? What crm.hospital_ready counts, turned into steps. Kept free of server code, so that it can be tested. */
export type Ready = {
  id: string; name: string; hospital: boolean; phone: string | null; emergency: string | null; doctors: number; timed: number; no_login: number; staff: number; with_pin: number; empty_desks: string[]; desks: number;
  wards: number; beds: number; theatres: number; chairs: number; prices: number; hours: number; visiting: number; review: boolean; practice: number; patients: boolean;
};
export type ReadyStep = { key: string; label: string; state: 'done' | 'part' | 'open'; says: string; why?: string; href: string };

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

/** Without these a patient cannot be booked, seen, admitted or called back. In the order in which they are best done. */
export function neededSteps(r: Ready): ReadyStep[] {
  const steps: ReadyStep[] = [
    { key: 'phone', label: 'The number patients call', state: r.phone ? 'done' : 'open', says: r.phone ? r.phone : 'No number yet', why: 'It stands on every page a patient opens from a link, and in the call scripts.', href: `/settings/centres/${r.id}` },
    { key: 'doctors', label: 'Doctors', state: r.doctors > 0 ? 'done' : 'open', says: r.doctors > 0 ? n(r.doctors, 'doctor') : 'No doctor yet', why: 'With their speciality.', href: '/settings/consultants' },
    { key: 'timings', label: 'OPD hours of the doctors', state: r.timed === 0 ? 'open' : r.timed < r.doctors ? 'part' : 'done', says: r.doctors === 0 ? 'After the doctors' : r.timed >= r.doctors ? 'Every doctor has OPD hours' : `${r.timed} of ${n(r.doctors, 'doctor')} ${r.doctors === 1 ? 'has' : 'have'} OPD hours`, why: 'A doctor without OPD hours cannot be booked.', href: '/settings/opd-timings' },
    { key: 'staff', label: 'Staff with a PIN', state: r.with_pin === 0 ? 'open' : r.with_pin < r.staff ? 'part' : 'done', says: r.staff === 0 ? 'Nobody yet' : r.with_pin >= r.staff ? `${n(r.staff, 'person', 'people')}, all with a PIN` : `${r.with_pin} of ${n(r.staff, 'person', 'people')} ${r.staff === 1 ? 'has' : 'have'} a PIN`, why: 'Add the person with a role, then make the PIN link on the same page.', href: '/settings/staff' },
    { key: 'desks', label: 'Somebody at every desk', state: r.empty_desks.length === 0 ? 'done' : r.empty_desks.length < r.desks ? 'part' : 'open', says: r.empty_desks.length === 0 ? 'Every desk has somebody' : r.empty_desks.length >= r.desks ? 'Nobody at any desk' : `Nobody yet: ${r.empty_desks.join(', ')}`, why: 'Work goes to desks. Where nobody sits, nobody sees it. One person can have several roles.', href: '/settings/staff-roles' },
  ];
  if (r.hospital) {
    steps.push({ key: 'beds', label: 'Wards and beds', state: r.beds > 0 ? 'done' : r.wards > 0 ? 'part' : 'open', says: r.beds > 0 ? `${n(r.wards, 'ward')}, ${n(r.beds, 'bed')}` : r.wards > 0 ? `${n(r.wards, 'ward')}, no beds yet` : 'No ward yet', why: 'Needed to admit a patient.', href: r.wards > 0 ? '/settings/beds' : '/settings/wards' });
    steps.push({ key: 'theatres', label: 'Theatres and cath lab', state: r.theatres > 0 ? 'done' : 'open', says: r.theatres > 0 ? n(r.theatres, 'theatre') : 'No theatre yet', why: 'Needed to book an operation.', href: '/settings/theatres' });
  }
  return steps;
}
/** The app works without these; the work is better with them. */
export function laterSteps(r: Ready): ReadyStep[] {
  const yes = (key: string, label: string, k: number, one: string, many: string, none: string, href: string, why?: string): ReadyStep => ({ key, label, state: k > 0 ? 'done' : 'open', says: k > 0 ? n(k, one, many) : none, why, href });
  return [
    { key: 'emergency', label: 'The number for emergencies', state: r.emergency ? 'done' : 'open', says: r.emergency ?? 'Only the usual number', href: `/settings/centres/${r.id}` },
    yes('prices', 'Package prices', r.prices, 'price', 'prices', 'No price yet', '/settings/package-prices', 'The counsellor makes estimates from them.'),
    yes('hours', 'Working hours of the desks', r.hours, 'desk with hours', 'desks with hours', 'Every desk is taken to be open day and night', '/settings/desk-hours', 'An enquiry that comes at night is counted from the morning.'),
    yes('visiting', 'Visiting hours', r.visiting, 'set of visiting hours', 'sets of visiting hours', 'No visiting hours yet', '/settings/visiting-hours'),
    yes('chairs', 'Day-care chairs', r.chairs, 'chair', 'chairs', 'No chair yet', '/settings/daycare-chairs', 'For chemotherapy, infusions, transfusions and dialysis.'),
    { key: 'review', label: 'Google review link', state: r.review ? 'done' : 'open', says: r.review ? 'There' : 'Not there yet', why: 'Happy patients are asked for a review only when there is a link.', href: '/settings/review-links' },
    ...(r.no_login > 0 ? [{ key: 'doctor_login', label: 'Doctors who sign in themselves', state: r.no_login < r.doctors ? 'part' as const : 'open' as const, says: `${r.doctors - r.no_login} of ${n(r.doctors, 'doctor')}`, why: 'A doctor without a sign-in sees nothing of their own. Choose the person on the page of the doctor.', href: '/settings/consultants' }] : []),
  ];
}
export const openSteps = (r: Ready) => neededSteps(r).filter((s) => s.state !== 'done');
/** Not to be used for patients yet: something without which the first step cannot be taken. */
export const notReady = (r: Ready) => neededSteps(r).some((s) => s.state === 'open');
