import { describe, expect, it } from 'vitest';
import { deskForRole, kbBlocks } from '@/lib/knowledge';

describe('knowledge base', () => {
  it('splits a body into say lines, paragraphs and lists', () => {
    const b = kbBlocks('Say: "Namaste"\nAsk:\n- Who is the patient?\n- Since when?\n\nThen book it.');
    expect(b.map((x) => x.type)).toEqual(['say', 'p', 'list', 'p']);
    expect(b[2]).toEqual({ type: 'list', items: ['Who is the patient?', 'Since when?'] });
  });
  it('puts each desk first', () => {
    expect(deskForRole('call_centre_agent')).toBe('call_centre');
    expect(deskForRole('cmd')).toBeNull();
  });
});
