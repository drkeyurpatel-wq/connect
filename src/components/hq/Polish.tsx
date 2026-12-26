'use client';

import { useState } from 'react';
import { BrainCircuit, Undo2 } from 'lucide-react';
import { useModelOn } from '@/components/shared/Rights';
import { HOW, type How } from '@/lib/how';
import { cx } from './ui';

/**
 * Beside a message a person is writing: the language model writes it simpler, shorter, warmer or in another language. The result only fills the
 * box; the person reads it, may go back to the old text, and sends it as before. Nothing is shown while no language model is connected.
 */
export function Polish({ person, text, onText, big }: { person: string | null | undefined; text: string; onText: (text: string) => void; big?: boolean }) {
  const on = useModelOn(); const [busy, setBusy] = useState<How | null>(null); const [was, setWas] = useState<string | null>(null); const [error, setError] = useState<string | null>(null);
  if (!on || !person) return null;
  const go = async (how: How) => {
    setBusy(how); setError(null);
    try {
      const r = await fetch('/api/ai/draft', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ person, text, how }) }); const j = (await r.json()) as { text?: string; error?: string };
      if (j.text) { setWas(text); onText(j.text); } else setError(j.error ?? 'The language model gave no answer. Your text is as it was.');
    } catch { setError('No connection. Your text is as it was.'); } finally { setBusy(null); }
  };
  const chip = cx('inline-flex items-center rounded-md border border-ai-200 bg-white font-medium text-ai-800 hover:bg-ai-50 disabled:opacity-50', big ? 'h-11 px-3 text-base' : 'h-9 px-2 text-xs lg:h-7');
  return (
    <div className="mt-1.5">
      <p className={cx('mb-1 flex items-center gap-1.5 text-slate-600', big ? 'text-sm' : 'text-tiny')}><BrainCircuit className="h-3.5 w-3.5 shrink-0 text-ai-700" aria-hidden /><span>Let the AI word it. Names, dates and numbers do not leave our server.</span></p>
      <div className="flex flex-wrap gap-1.5">
        {HOW.map(([k, label]) => <button key={k} type="button" disabled={busy !== null || text.trim().length < 5} onClick={() => void go(k)} className={chip}>{busy === k ? <span className="animate-pulse">Writing</span> : <span>{label}</span>}</button>)}
        {was !== null && was !== text ? <button type="button" onClick={() => { onText(was); setWas(null); }} className={cx(chip, 'gap-1 !text-slate-700')}><Undo2 className="h-3.5 w-3.5" aria-hidden /><span>My text again</span></button> : null}
      </div>
      {error ? <p role="alert" className={cx('mt-1.5 rounded bg-red-50 px-2 py-1.5 text-red-800', big ? 'text-base' : 'text-xs')}>{error}</p> : null}
    </div>
  );
}
