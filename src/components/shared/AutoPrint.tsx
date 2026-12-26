'use client';

import { useEffect } from 'react';

/** Opens the print box as soon as the page is there, and closes the small window afterwards. */
export function AutoPrint() {
  useEffect(() => {
    const done = () => { if (window.opener) window.close(); }; window.addEventListener('afterprint', done); const t = setTimeout(() => window.print(), 250);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', done); };
  }, []);
  return <button type="button" onClick={() => window.print()} className="mx-auto mt-4 block h-11 rounded-md border border-slate-300 px-4 text-sm font-medium print:hidden">Print</button>;
}
