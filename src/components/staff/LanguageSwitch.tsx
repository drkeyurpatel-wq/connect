'use client';

import { useTransition } from 'react';
import { setLanguage } from '@/app/actions';

const LANGS = [['en', 'EN', 'English'], ['gu', 'ગુ', 'ગુજરાતી'], ['hi', 'हि', 'हिन्दी']] as const;

/** Three buttons in the header. The words change where they stand; anything half typed on the screen stays. */
export function LanguageSwitch({ current }: { current: 'en' | 'gu' | 'hi' }) {
  const [busy, start] = useTransition();
  const pick = (code: string) => { if (busy || code === current) return; const data = new FormData(); data.set('lang', code); start(async () => { await setLanguage(data); }); };
  return (
    <div className="flex" role="group" aria-label="Language" data-keep-words>
      {LANGS.map(([code, short, name], i) => (
        <button key={code} type="button" onClick={() => pick(code)} disabled={busy} aria-label={name} aria-pressed={current === code} data-lang={code}
          className={`h-11 min-w-11 border border-slate-300 px-2 text-sm font-medium disabled:opacity-60 ${i === 0 ? 'rounded-l-lg' : i === 2 ? 'rounded-r-lg border-l-0' : 'border-l-0'} ${current === code ? 'bg-brand text-brand-fg' : 'bg-white'}`}>{short}</button>
      ))}
    </div>
  );
}
