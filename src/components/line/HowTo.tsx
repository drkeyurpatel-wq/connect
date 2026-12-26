'use client';

import { HelpCircle } from 'lucide-react';
import { useEffect, useState } from 'react';

/** "How this works": a few short steps. Open the first time a person comes here, closed after that. */
export function HowTo({ id, steps }: { id: string; steps: string[] }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { try { if (!localStorage.getItem(`h1_how_${id}`)) { setOpen(true); localStorage.setItem(`h1_how_${id}`, '1'); } } catch { /* private window: leave it closed */ } }, [id]);
  return (
    <div className="mt-1">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="inline-flex min-h-11 items-center gap-1.5 text-grid font-medium text-teal-800 hover:underline lg:min-h-8"><HelpCircle className="h-4 w-4" aria-hidden /><span>How this works</span></button>
      {open ? <ol className="mb-1 max-w-3xl space-y-1 rounded-md border border-teal-200 bg-teal-50 px-3 py-2.5 text-grid text-slate-800">{steps.map((s, i) => <li key={s} className="flex gap-2.5"><span className="font-semibold text-teal-800">{i + 1}</span><span>{s}</span></li>)}</ol> : null}
    </div>
  );
}
