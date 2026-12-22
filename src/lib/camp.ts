/** What a camp screening flag means, in plain words. Same limits as crm_private.camp_flags. */
export const CAMP_FLAGS: Record<string, string> = {
  high_bp: 'High BP (140/90 or more)',
  high_sugar: 'High sugar (200 random, 126 fasting, or more)',
  obesity: 'BMI 30 or more',
  low_oxygen: 'Oxygen below 94',
};
export const flagText = (f: string) => CAMP_FLAGS[f] ?? f;

/** BMI from weight in kg and height in cm, one decimal; null when either is missing. Matches the database. */
export function bmiOf(weightKg: number | null, heightCm: number | null): number | null {
  if (!weightKg || !heightCm) return null;
  return Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10;
}
