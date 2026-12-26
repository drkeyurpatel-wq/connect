/** Shared by the in-patient board, the stay screen and the wall screen. */
export type StayRow = {
  day_of_stay: number; expected_stay_days: number | null; expected_discharge_on: string | null;
  long_stay: boolean; no_discharge_date: boolean; no_plan_today: boolean; manual_flags: string[];
};

/** "Day 3 of 5", or "Day 3" when nobody has said how long the stay should be. */
export function dayLine(r: StayRow): string {
  return r.expected_stay_days ? `Day ${r.day_of_stay} of ${r.expected_stay_days}` : `Day ${r.day_of_stay}`;
}

/** Every flag on a patient in plain words: the ones the system works out first, then the ones staff raised. */
export function flagNames(r: StayRow): string[] {
  return [
    ...(r.long_stay ? ['Stay longer than expected'] : []),
    ...(r.no_discharge_date ? ['No expected discharge date'] : []),
    ...(r.no_plan_today ? ['No plan entered today'] : []),
    ...r.manual_flags,
  ];
}

export function ageFrom(dateOfBirth: string | null): string | null {
  if (!dateOfBirth) return null;
  const born = new Date(`${dateOfBirth}T00:00:00Z`);
  const now = new Date();
  let years = now.getUTCFullYear() - born.getUTCFullYear();
  if (now.getUTCMonth() < born.getUTCMonth() || (now.getUTCMonth() === born.getUTCMonth() && now.getUTCDate() < born.getUTCDate())) years -= 1;
  return years >= 0 && years < 130 ? `${years} y` : null;
}

/** The age in whole years, for the patient's name line. */
export function yearsOf(dateOfBirth: string | null | undefined): number | null {
  const a = ageFrom(dateOfBirth ?? null);
  return a ? Number(a.split(' ')[0]) : null;
}
