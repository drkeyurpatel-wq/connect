'use client';

import { useRouter } from 'next/navigation';
import { addressOf } from '@/lib/paged';

/** A filter that opens the page again with what was picked. The rest of the address stays as it is. */
export function PickGo({ label, name, value, options, path, keep = {}, all, names = false }: { label: string; name: string; value: string; options: { value: string; label: string; n?: number }[]; path: string; keep?: Record<string, string | null | undefined>; /** The first choice: no filter. */ all: string; /** The choices are names, which are not translated. */ names?: boolean }) {
  const router = useRouter();
  return (
    <select aria-label={label} value={value} onChange={(e) => router.push(addressOf(path, { ...keep, [name]: e.target.value || null }))} className="h-11 min-w-0 max-w-full rounded-md border border-slate-300 bg-white px-2 text-base md:h-8 md:max-w-64 md:text-grid" {...(names ? { 'data-keep-words': '' } : {})}>
      <option value="" data-words>{all}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}{o.n === undefined ? '' : ` (${o.n.toLocaleString('en-IN')})`}</option>)}
    </select>
  );
}
