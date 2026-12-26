'use client';

import { useEffect, useState } from 'react';
import { Phone } from 'lucide-react';

/** On a phone: the way to the form, and the call, at the thumb. It goes away while the form is on the screen. */
export function JumpBar({ book, call, phone }: { book: string; call: string; phone: string | null }) {
  const [seen, setSeen] = useState(true);
  useEffect(() => { const el = document.getElementById('form'); if (!el) return; const o = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin: '0px 0px -80px 0px' }); o.observe(el); return () => o.disconnect(); }, []);
  if (seen) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-10 flex gap-2 border-t border-line bg-white p-3 lg:hidden">
      {phone ? <a href={`tel:${phone}`} className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-brand px-4 text-base font-semibold text-teal-800"><Phone className="h-5 w-5" aria-hidden /><span>{call}</span></a> : null}
      <a href="#form" className="inline-flex h-12 flex-1 items-center justify-center rounded-lg bg-brand px-4 text-base font-semibold text-white">{book}</a>
    </div>
  );
}
