'use client';

import { useState } from 'react';
import { Search } from 'lucide-react';
import { Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';

type Item = { href: string; title: string; intro: string };
export type SettingsPart = { name: string; help: string; items: Item[] };

/** All settings on one page, by part; a few letters leave only what fits. Enter opens the first one. */
export function SettingsBrowse({ parts }: { parts: SettingsPart[] }) {
  const [q, setQ] = useState(''); const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = parts.map((p) => ({ ...p, items: words.length === 0 ? p.items : p.items.filter((l) => { const t = `${l.title} ${l.intro} ${p.name}`.toLowerCase(); return words.every((w) => t.includes(w)); }) })).filter((p) => p.items.length > 0);
  return (
    <>
      <label className="mt-3 flex h-12 max-w-xl items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 focus-within:border-brand xl:h-[42px]"><Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && words.length > 0 && shown[0]) document.getElementById('settings-parts')?.querySelector('a')?.click(); }} placeholder="What do you want to change?" aria-label="What do you want to change?" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-base shadow-none outline-none focus:!shadow-none" /></label>
      {shown.length === 0 ? <p className="mt-4 text-grid">Nothing with that name. Try another word, for example bed, doctor or price.</p> : (
        <div id="settings-parts" className="mt-3 gap-3 md:columns-2 xl:columns-3">{shown.map((p) => (
          <Panel key={p.name} className="mb-3 break-inside-avoid"><PanelHead title={p.name} note={p.help} />
            <ul className="divide-y divide-line">{p.items.map((l) => (
              <li key={l.href}><Link href={l.href} title={l.intro} className="block px-3 py-2.5 hover:bg-teal-50 md:py-1.5"><span className="block text-grid font-medium">{l.title}</span><span className="line-clamp-2 text-xs text-slate-600 md:line-clamp-1">{l.intro}</span></Link></li>))}</ul></Panel>))}</div>)}
    </>
  );
}
