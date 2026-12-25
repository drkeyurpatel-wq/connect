import Link from '@/components/shared/Link';

export type Tab = { key: string; label: string; href: string; n?: number | null; late?: number | null };

/** The parts of one list, with how many are in each. Slides sideways on a phone. */
export function Tabs({ tabs, current, label }: { tabs: Tab[]; current: string; label: string }) {
  return (
    <nav aria-label={label} className="-mx-4 mt-5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 border-b border-slate-200">
        {tabs.map((t) => {
          const on = t.key === current;
          return (
            <li key={t.key}>
              <Link href={t.href} aria-current={on ? 'page' : undefined} className={`-mb-px flex min-h-12 items-center gap-2 border-b-[3px] px-3 text-base ${on ? 'border-teal-700 font-semibold text-teal-800' : 'border-transparent text-slate-700 hover:border-slate-300'}`}>
                <span>{t.label}</span>
                {t.n === undefined || t.n === null ? null : <span className={`min-w-6 rounded-full px-1.5 text-center text-sm font-semibold ${t.late ? 'bg-red-100 text-red-800' : on ? 'bg-teal-100 text-teal-900' : 'bg-slate-100 text-slate-700'}`}>{t.n}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
