/** The call behind a booking by video, as the database gives it. Without a link nothing is known. */
export type VideoCall = { made_at?: string; /** Since when the patient has been in the call. */ joined_at?: string | null; /** The doctor was in the call and the patient was not. */ missed_at?: string | null };

/** How far the call is, in the words of a list. */
export function callWord(c: VideoCall | null | undefined): { word: string; tone: 'good' | 'warn' | 'info' } {
  if (!c?.made_at) return { word: 'No call link yet', tone: 'warn' };
  if (c.joined_at) return { word: 'In the call', tone: 'good' };
  return c.missed_at ? { word: 'Was not in the call', tone: 'warn' } : { word: 'Video', tone: 'info' };
}
