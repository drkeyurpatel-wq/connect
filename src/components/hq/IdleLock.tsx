'use client';

import { useEffect, useRef, useState } from 'react';
import { alone, lockUrl, touched } from '@/lib/presence';
import { btn, cx } from './ui';

const SIGNS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;

/** Locks a screen that nobody uses: patients' details do not stay open on a shared desktop. A minute before, one touch keeps it open. */
export function IdleLock({ minutes }: { minutes: number }) {
  const [soon, setSoon] = useState(false); const stay = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const limit = minutes * 60_000; const here = () => { touched(); setSoon(false); };
    const check = () => {
      const for_ = alone();
      if (for_ >= limit) { window.location.assign(lockUrl()); return; }
      setSoon(for_ >= limit - 60_000);
    };
    SIGNS.forEach((s) => window.addEventListener(s, here, { passive: true })); const t = setInterval(check, 5_000); document.addEventListener('visibilitychange', check);
    return () => { SIGNS.forEach((s) => window.removeEventListener(s, here)); clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, [minutes]);
  useEffect(() => { if (soon) stay.current?.focus(); }, [soon]);
  if (!soon) return null;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/40 p-4" role="alertdialog" aria-modal="true" aria-labelledby="idle-title" aria-describedby="idle-text">
      <div className="w-full max-w-sm rounded-lg bg-white p-5 shadow-xl"><h2 id="idle-title" className="text-lg font-semibold">Are you still there?</h2><p id="idle-text" className="mt-1.5 text-head text-slate-700">This screen locks in less than a minute, so that patients’ details do not stay open. Your PIN opens it again.</p>
        <button ref={stay} type="button" onClick={() => { touched(); setSoon(false); }} className={cx(btn('main', 'md'), 'mt-4 w-full')}>I am here</button></div>
    </div>
  );
}
