import { describe, expect, it } from 'vitest';
import { EDU_KIND, EDU_STAGE, STAGE_ORDER } from '@/lib/education';

describe('education library words', () => {
  it('names every stage and kind the database allows, in care order', () => {
    expect(STAGE_ORDER).toEqual(['before_visit', 'before_surgery', 'after_surgery', 'after_discharge', 'general']);
    for (const s of STAGE_ORDER) expect(EDU_STAGE[s]).toBeTruthy();
    for (const k of ['leaflet', 'video', 'link']) expect(EDU_KIND[k]).toBeTruthy();
  });
});
