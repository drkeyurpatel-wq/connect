'use client';

import { useState } from 'react';

export type FreeBed = { id: string; code: string; ward: string };

/** The free beds as buttons, ward by ward, so nobody has to scroll a long list. */
export function BedPick({ beds, value = '', onPick }: { beds: FreeBed[]; value?: string; onPick?: (bed: FreeBed) => void }) {
  const [bed, setBed] = useState(value);
  const wards = Array.from(new Set(beds.map((b) => b.ward)));
  if (beds.length === 0) return <p className="rounded-lg bg-amber-50 px-4 py-3 text-base text-amber-950">No bed is free. Ask the room coordinator to free one.</p>;
  return (
    <div className="space-y-4">
      <input type="hidden" hidden name="bed_id" value={bed} />
      {wards.map((w) => (
        <fieldset key={w}>
          <legend className="mb-1.5 text-base font-semibold" data-keep-words>{w}</legend>
          <div className="flex flex-wrap gap-2">
            {beds.filter((b) => b.ward === w).map((b) => (
              <button key={b.id} type="button" aria-pressed={bed === b.id} onClick={() => { setBed(b.id); onPick?.(b); }} data-keep-words
                className={`min-h-12 min-w-[5rem] rounded-lg border px-3 text-base font-semibold ${bed === b.id ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 bg-white hover:border-teal-700'}`}>{b.code}</button>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
