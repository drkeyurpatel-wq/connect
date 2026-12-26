/** Where a desk goes on after it has added a new patient, or found out that the patient is on record already. */
export const AFTER = {
  book: { to: '/appointments/new?person={id}', verb: 'Book', save: 'Save, then pick the time', back: ['/appointments', 'Appointments'] },
  daycare: { to: '/daycare/new?person={id}', verb: 'Book', save: 'Save, then pick the chair', back: ['/daycare', 'Day-care'] },
  check: { to: '/health-checks/new?person={id}', verb: 'Book', save: 'Save, then pick the plan', back: ['/health-checks', 'Health checks'] },
  card: { to: '/loyalty/new?person={id}', verb: 'Choose', save: 'Save, then pick the card', back: ['/loyalty', 'Loyalty cards'] },
  opinion: { to: '/opinions/new?person={id}', verb: 'Choose', save: 'Save, then write the question', back: ['/opinions', 'Second opinions'] },
  homecare: { to: '/home-care/new?person={id}', verb: 'Choose', save: 'Save, then plan the visits', back: ['/home-care', 'Home care'] },
} as const;
export type After = keyof typeof AFTER;
export const afterAdding = (v: unknown): After | undefined => (typeof v === 'string' && Object.prototype.hasOwnProperty.call(AFTER, v) ? (v as After) : undefined);
