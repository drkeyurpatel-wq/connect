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

const PART_OF_DAY: Record<'gu' | 'hi', (h: number) => string> = {
  gu: (h) => (h < 12 ? 'સવારે' : h < 16 ? 'બપોરે' : h < 20 ? 'સાંજે' : 'રાત્રે'),
  hi: (h) => (h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : h < 20 ? 'शाम' : 'रात'),
};
/** "10:00-12:00, 17:00-20:00" as "10 am to 12 pm, 5 pm to 8 pm"; in Gujarati "સવારે 10 થી બપોરે 12", in Hindi "सुबह 10 से दोपहर 12". */
export function slotsText(slots: string | null | undefined, lang: string | null = 'en'): string {
  if (lang === 'gu' || lang === 'hi') {
    if (!slots) return lang === 'gu' ? 'ગમે ત્યારે' : 'किसी भी समय';
    const said = (hm: string) => { const [h, m] = hm.split(':').map(Number); return `${PART_OF_DAY[lang](h)} ${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, '0')}` : ''}`; };
    return slots.split(/\s*,\s*/).map((s) => { const [a, b] = s.split('-').map(said); return `${a} ${lang === 'gu' ? 'થી' : 'से'} ${a.split(' ')[0] === b.split(' ')[0] ? b.split(' ')[1] : b}`; }).join(', ');
  }
  if (!slots) return 'any time';
  const t = (hm: string) => { const [h, m] = hm.split(':').map(Number); const h12 = h % 12 === 0 ? 12 : h % 12; return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`; };
  return slots.split(/\s*,\s*/).map((s) => { const [a, b] = s.split('-'); return `${t(a)} to ${t(b)}`; }).join(', ');
}
