import { describe, expect, it } from 'vitest';
import type { AskNames } from '../src/lib/ask';
import { fromAnswer, messageFor, prepare, QUESTION, schemaFor, WRITING } from '../src/lib/ask-ai';
import { mask } from '../src/lib/ai-mask';

const n: AskNames = {
  hospitals: [{ id: 'h1', name: 'Health1 Shilaj' }, { id: 'h2', name: 'Health1 Vastral' }],
  doctors: [{ id: 'd1', name: 'Dr Arjun Mehta (demo)' }, { id: 'd2', name: 'Dr Rakesh Patel (demo)' }, { id: 'd3', name: 'Dr Jinal Patel (demo)' }],
  specialities: [{ id: 's1', name: 'Cardiology' }], stops: ['enquiry', 'tests', 'surgery', 'bed'],
};
const none = { clear: true, list: 'late', stage: '', view: '', payer: '', quiet_days: 0, day: '', speciality: '', search: '' };
const read = (q: string, a: Partial<typeof none>) => fromAnswer(JSON.stringify({ ...none, ...a }), prepare(q, n), n);

describe('a question for the language model', () => {
  it('keeps the hospital, the doctor and every name on our server', () => {
    const p = prepare("Which of Dr Mehta's patients at Health1 Vastral has nobody called for 6 days, maybe Rameshbhai", n);
    expect(p).toMatchObject({ centre: 'h2', doctor: 'd1' }); expect(p.m.text).toContain('[[doctor]]'); expect(p.m.text).toContain('[[hospital]]'); expect(p.m.text).toContain('6 days');
    expect(p.m.text).not.toMatch(/mehta|vastral|ramesh/i); expect(p.m.kept).toContain('Rameshbhai');
  });
  it('leaves an unclear doctor as a hidden word instead of guessing', () => {
    const p = prepare('surgery of doctor patel please', n); expect(p.doctor).toBe(''); expect(p.m.text).not.toMatch(/patel/i);
  });
  it('offers the model exactly the lists, stages and settings the app has', () => {
    const s = schemaFor(n) as { required: string[]; properties: Record<string, { enum?: string[] }> };
    expect(s.required.sort()).toEqual(Object.keys(none).sort()); expect(s.properties.stage.enum).toContain('surgery.no_date'); expect(s.properties.speciality.enum).toEqual(['', 'Cardiology']);
    for (const x of s.properties.stage.enum!.filter(Boolean)) expect(QUESTION, x).toContain(x);
  });
});

describe('the answer of the language model', () => {
  it('becomes a list with its filters in words', () => {
    const a = read('x at Shilaj', { list: 'surgery', stage: 'surgery.no_date', payer: 'pmjay', quiet_days: 7 })!;
    expect(a).toMatchObject({ list: 'surgery', centre: 'h1', params: { stage: 'advised,told,missed', payer: 'pmjay', quiet: '7' } }); expect(a.words).toEqual(['Surgery', 'No date yet', 'PMJAY']); expect(a.facts).toEqual(['Shilaj', '7 days']);
  });
  it('puts a hidden name back as the search word', () => {
    expect(read('tests of Rameshbhai Trivedi please', { list: 'tests', search: '[[1]]' })!.params.q).toBe('Rameshbhai Trivedi'); expect(read('tests please', { list: 'tests', search: '[[4]]' })!.params.q).toBe('');
  });
  it('is not used when it is unclear, broken, made up, or a list the person does not have', () => {
    expect(read('x', { clear: false })).toBeNull(); expect(fromAnswer('{"clear": true, "li', prepare('x', n), n)).toBeNull(); expect(fromAnswer('{"clear":true}', prepare('x', n), n)).toBeNull();
    expect(read('x', { list: 'billing' })).toBeNull(); expect(read('x', { list: 'theatre' })).toBeNull(); expect(read('x', { list: 'arrivals' })).not.toBeNull();
  });
  it('drops a stage of another list and impossible days', () => {
    expect(read('x', { list: 'tests', stage: 'surgery.told' })!.params.stage).toBe(''); expect(read('x', { list: 'tests', quiet_days: 9000 })!.params.quiet).toBe('180'); expect(read('x', { list: 'tests', quiet_days: -3 })!.params.quiet).toBe('');
  });
});

describe('wording a message', () => {
  it('sends the task and the message without names', () => {
    const t = messageFor('gu', mask('Namaste Heena, please come on 26 Dec', ['Heena Shah'])); expect(t).toContain('Gujarati'); expect(t).toContain('<message>'); expect(t).not.toMatch(/Heena|26/); expect(WRITING).toContain('Add no fact');
  });
});
