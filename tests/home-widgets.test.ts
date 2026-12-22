import { describe, expect, it } from 'vitest';
import { tilesFor } from '@/components/staff/HomeWidgets';

const all = () => true;
const n = { appts_today: 3, leads_today: 2 };

describe('home tiles', () => {
  it('gives each kind of role its own tiles', () => {
    expect(tilesFor('front_desk', all, n, false)[0].title).toBe('Front desk today');
    expect(tilesFor('call_centre_agent', all, n, false)[0].title).toBe('Call centre today');
    expect(tilesFor('cmd', all, n, false).map((g) => g.title)).toEqual(['Enquiry to OPD today', 'In hospital today', 'Needs attention']);
    expect(tilesFor('consultant', all, n, true)[0].title).toBe('My patients today');
  });
  it('hides a tile whose list the role cannot open', () => {
    const noBeds = (p: string) => p !== 'bed.view';
    const tiles = tilesFor('front_desk', noBeds, n, false)[0].tiles.map((t) => t.key);
    expect(tiles).not.toContain('beds_free');
    expect(tiles).toContain('appts_today');
  });
});
