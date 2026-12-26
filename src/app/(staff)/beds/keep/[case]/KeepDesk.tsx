'use client';

import { useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { Check } from 'lucide-react';
import { btn, cx, Panel, PanelHead } from '@/components/hq/ui';
import { reserveBed, type BedState } from '../../actions';

export type FreeOne = { id: string; code: string; ward: string; room: string };

/** The free beds by ward, those of the room the family asked for first. One tap picks a bed, the button keeps it. */
export function KeepDesk({ caseId, beds, wants, kept }: { caseId: string; beds: FreeOne[]; wants: string | null; kept: string | null }) {
  const [state, action] = useFormState<BedState, FormData>(reserveBed, {}); const same = (b: FreeOne) => b.room.toLowerCase() === (wants ?? '').toLowerCase(); const [bed, setBed] = useState(beds.find(same)?.id ?? ''); const one = beds.find((b) => b.id === bed);
  const groups = [{ title: wants && beds.some(same) ? 'The room the family asked for' : null, rows: beds.filter(same) }, { title: beds.some(same) ? 'Other rooms' : null, rows: beds.filter((b) => !same(b)) }].filter((g) => g.rows.length > 0);
  return (
    <form action={action}>
      <input type="hidden" hidden name="case_id" value={caseId} /><input type="hidden" hidden name="then" value="beds" /><input type="hidden" hidden name="bed_id" value={bed} />
      <Panel><PanelHead title={kept ? 'Take another bed' : 'Free now'} note={<span data-keep-words>{beds.length}</span>} />
        {beds.length === 0 ? <p className="px-3 py-6 text-center text-grid text-slate-600">No bed is free now. The list beside shows who goes home before that day.</p> : <div className="space-y-4 p-3">
          {wants && !beds.some(same) ? <p className="rounded-md bg-amber-50 px-3 py-2 text-grid text-amber-950"><span>No free bed of this kind</span>: <span>{wants}</span></p> : null}
          {groups.map((g, i) => <div key={i}>{g.title ? <h3 className="mb-1.5 text-xs font-medium text-slate-600">{g.title}</h3> : null}
            {Array.from(new Set(g.rows.map((b) => b.ward))).map((w) => { const rows = g.rows.filter((b) => b.ward === w); const room = Array.from(new Set(rows.map((b) => b.room))); return (
              <fieldset key={w} className="mb-3 last:mb-0"><legend className="mb-1.5 text-grid font-semibold"><span data-keep-words>{w}</span>{room.length === 1 && !w.toLowerCase().includes(room[0].toLowerCase()) ? <span className="font-normal text-slate-600">, <span>{room[0]}</span></span> : null}</legend>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">{rows.map((b) => <button key={b.id} type="button" aria-pressed={bed === b.id} onClick={() => setBed(b.id)} className={cx('flex h-12 items-center justify-center gap-1.5 rounded-md border text-head font-semibold tabular-nums', bed === b.id ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white hover:border-brand hover:bg-teal-50')}>{bed === b.id ? <Check className="h-4 w-4" aria-hidden /> : null}<span data-keep-words>{b.code}</span></button>)}</div></fieldset>); })}</div>)}
        </div>}
        {beds.length > 0 ? <div className="save-bar sticky bottom-0 flex flex-wrap items-center gap-3 rounded-b-lg border-t border-line bg-white px-3 py-2.5 max-lg:bottom-16">
          <p className="min-w-0 flex-1 text-grid">{state.error ? <span role="alert" className="font-medium text-red-700">{state.error}</span> : one ? <><b className="font-semibold" data-keep-words>{one.code}</b>, <span data-keep-words>{one.ward}</span></> : <span className="text-slate-600">Pick a bed</span>}</p><Keep code={one?.code ?? null} /></div> : null}
      </Panel>
    </form>
  );
}
function Keep({ code }: { code: string | null }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={!code || pending} className={cx(btn('main', 'md'), 'min-w-32 disabled:opacity-50')}>{pending ? <span>Saving</span> : <><span>Keep</span>{code ? <span data-keep-words>{code}</span> : null}</>}</button>;
}
