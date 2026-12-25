'use client';

import { useState } from 'react';
import Link from '@/components/shared/Link';

type Item = { href: string; title: string; intro: string };
export type SettingsPart = { name: string; help: string; items: Item[] };

const Rows = ({ items }: { items: Item[] }) => (
  <ul className="divide-y divide-slate-200">{items.map((l) => (
    <li key={l.href}><Link href={l.href} className="block px-4 py-3 hover:bg-teal-50"><span className="block text-base font-semibold">{l.title}</span><span className="block text-base text-slate-600">{l.intro}</span></Link></li>))}
  </ul>
);

/** All settings: seven parts to open, or a few letters of what you are looking for. */
export function SettingsBrowse({ parts }: { parts: SettingsPart[] }) {
  const [q, setQ] = useState('');
  const low = q.trim().toLowerCase();
  const found = low ? parts.flatMap((p) => p.items).filter((l) => `${l.title} ${l.intro}`.toLowerCase().includes(low)) : [];
  return (
    <>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="What do you want to change?" aria-label="What do you want to change?" className="mt-5 min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base sm:max-w-md" />
      {low ? (
        <div className="mt-4 max-w-3xl rounded-lg border border-slate-300">{found.length > 0 ? <Rows items={found} /> : <p className="p-4 text-base">Nothing with that name. Try another word, for example bed, doctor or price.</p>}</div>
      ) : (
        <div className="mt-5 grid items-start gap-3 lg:grid-cols-2">{parts.map((p) => (
          <details key={p.name} className="rounded-lg border border-slate-300">
            <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 px-4 py-2.5 [&::-webkit-details-marker]:hidden"><span><span className="block text-lg font-semibold">{p.name}</span><span className="block text-base text-slate-600">{p.help}</span></span><span className="text-base font-medium text-slate-600">{p.items.length}</span></summary>
            <div className="border-t border-slate-200"><Rows items={p.items} /></div>
          </details>))}
        </div>
      )}
    </>
  );
}
