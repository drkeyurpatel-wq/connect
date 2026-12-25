'use client';

import Link from '@/components/shared/Link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

export type NavItem = { href: string; label: string };
export type NavGroup = { label: string; items: NavItem[] };

const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'));

/**
 * Staff navigation. Wide screens: the groups in one row, each item a plain link, the current screen marked.
 * Phones: a bar at the bottom with My work, Patients and Menu; Menu opens every group in journey order.
 */
export function NavMenu({ groups, menuLabel, closeLabel, extras }: { groups: NavGroup[]; menuLabel: string; closeLabel: string; extras?: React.ReactNode }) {
  const path = usePathname() ?? '/';
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const all = groups.flatMap((g) => g.items);
  const first = all.slice(0, 2);
  const current = all.find((i) => isActive(path, i.href));

  return (
    <>
      <nav aria-label="Main" className="hidden border-t border-slate-100 md:block">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-x-6 gap-y-1 px-4 py-2">
          {groups.map((g) => (
            <div key={g.label} className="flex flex-wrap items-center gap-1">
              <span className="mr-1 text-xs text-slate-500">{g.label}</span>
              {g.items.map((i) => {
                const on = isActive(path, i.href);
                return (
                  <Link key={i.href} href={i.href} aria-current={on ? 'page' : undefined}
                    className={`flex h-10 items-center rounded-md px-3 text-sm font-medium ${on ? 'bg-brand text-brand-fg' : 'text-slate-700 hover:bg-teal-50 hover:text-brand'}`}>
                    {i.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      </nav>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        <div className="grid grid-cols-3">
          {first.map((i) => {
            const on = isActive(path, i.href);
            return (
              <Link key={i.href} href={i.href} aria-current={on ? 'page' : undefined}
                className={`flex h-14 items-center justify-center text-base font-semibold ${on ? 'text-brand' : 'text-slate-700'}`}>
                <span className={on ? 'border-b-2 border-brand pb-0.5' : ''}>{i.label}</span>
              </Link>
            );
          })}
          <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="staff-menu"
            className={`flex h-14 items-center justify-center text-base font-semibold ${current && !first.includes(current) ? 'text-brand' : 'text-slate-700'}`}>
            {current && !first.includes(current) ? current.label : menuLabel}
          </button>
        </div>
      </nav>

      {open ? (
        <div id="staff-menu" role="dialog" aria-modal="true" aria-label={menuLabel} className="fixed inset-0 z-40 flex flex-col bg-white md:hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <span className="text-lg font-semibold">{menuLabel}</span>
            <button ref={closeRef} type="button" onClick={() => setOpen(false)} className="h-11 rounded-lg border border-slate-300 px-4 text-base font-medium">{closeLabel}</button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 pb-8">
            {extras ? <div className="mt-4 border-b border-slate-100 pb-4">{extras}</div> : null}
            {groups.map((g) => (
              <section key={g.label} className="mt-5">
                <h2 className="text-sm text-slate-500">{g.label}</h2>
                <ul className="mt-1 divide-y divide-slate-100">
                  {g.items.map((i) => {
                    const on = isActive(path, i.href);
                    return (
                      <li key={i.href}>
                        <Link href={i.href} aria-current={on ? 'page' : undefined}
                          className={`flex min-h-12 items-center text-lg ${on ? 'font-semibold text-brand' : 'text-slate-900'}`}>{i.label}</Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}
