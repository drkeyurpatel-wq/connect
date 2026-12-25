'use client';

import { useEffect, useState } from 'react';
import { HelpCircle } from 'lucide-react';

/** "How this works": three short steps on every main screen. Open the first time a person comes here, closed after that. */
export function HowTo({ id, steps }: { id: string; steps: string[] }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try { if (!localStorage.getItem(`h1_how_${id}`)) { setOpen(true); localStorage.setItem(`h1_how_${id}`, '1'); } } catch { /* private window: leave it closed */ }
  }, [id]);
  return (
    <div className="mt-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="inline-flex min-h-11 items-center gap-1.5 text-base font-medium text-teal-800"><HelpCircle className="h-5 w-5" aria-hidden />How this works</button>
      {open ? (
        <ol className="mt-1 max-w-3xl space-y-1.5 rounded-lg bg-teal-50 p-4 text-base text-slate-800">
          {steps.map((s, i) => <li key={s} className="flex gap-3"><span className="font-bold text-teal-800">{i + 1}</span><span>{s}</span></li>)}
        </ol>
      ) : null}
    </div>
  );
}
