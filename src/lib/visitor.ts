/** Gate results in plain words, with a colour: good, warn or bad. */
export const GATE_WORDS: Record<string, { title: string; tone: 'good' | 'warn' | 'bad' }> = {
  ok: { title: 'Allowed in', tone: 'good' },
  out: { title: 'Gone out', tone: 'good' },
  outside_hours: { title: 'Not visiting hours now', tone: 'warn' },
  full: { title: 'Room is full: too many visitors inside', tone: 'warn' },
  stopped: { title: 'This pass has been stopped', tone: 'bad' },
  gone_home: { title: 'The patient has gone home', tone: 'bad' },
  ended: { title: 'This pass has ended', tone: 'bad' },
  not_found: { title: 'Pass not known. Send to the front desk.', tone: 'bad' },
  refused: { title: 'Could not check. Check the signal and try again.', tone: 'bad' },
};

/** "10:00-12:00, 17:00-20:00" as "10 am to 12 pm, 5 pm to 8 pm". */
export function slotsText(slots: string | null | undefined): string {
  if (!slots) return 'any time';
  const t = (hm: string) => { const [h, m] = hm.split(':').map(Number); const h12 = h % 12 === 0 ? 12 : h % 12; return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`; };
  return slots.split(/\s*,\s*/).map((s) => { const [a, b] = s.split('-'); return `${t(a)} to ${t(b)}`; }).join(', ');
}
