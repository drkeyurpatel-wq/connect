'use client';

import Link from '@/components/shared/Link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3, BedDouble, BookOpen, CalendarCheck, ChevronDown, ChevronRight, HeartPulse, Home, LayoutDashboard, ListChecks, Megaphone, Menu, PanelLeftClose, PanelLeftOpen, PhoneCall, Search, Stethoscope, UserSearch, X,
} from 'lucide-react';

export type FrameItem = { href: string; label: string };
export type FrameGroup = { key: string; label: string; items: FrameItem[] };

const ICONS: Record<string, typeof Home> = {
  today: LayoutDashboard, before: CalendarCheck, stay: BedDouble, after: HeartPulse, growth: Megaphone, numbers: BarChart3,
  work: ListChecks, leads: PhoneCall, appointments: CalendarCheck, patients: UserSearch, scripts: BookOpen, opd: Stethoscope,
};
const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'));

/**
 * The staff frame, matching the Health1 HRMS: a white side menu with the Health1 logo and one entry per area, a sticky top bar
 * with page search (Ctrl K) and the account menu, and the area's screens as a tab strip above each page. On a phone the side
 * menu slides in from the left.
 */
export function StaffFrame({ groups, user, account, words, children }: {
  groups: FrameGroup[];
  user: { name: string; role: string; initials: string };
  account: React.ReactNode;
  words: { menu: string; close: string; search: string; hide: string; show: string; noMatch: string };
  children: React.ReactNode;
}) {
  const path = usePathname() ?? '/';
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [finder, setFinder] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setOpen(false); setUserMenu(false); setFinder(false); }, [path]);
  useEffect(() => { setHidden(localStorage.getItem('h1_menu_hidden') === '1'); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFinder((v) => !v); }
      if (e.key === 'Escape') { setOpen(false); setUserMenu(false); setFinder(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (!userMenu) return;
    const onDown = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setUserMenu(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [userMenu]);

  // The area this screen belongs to: the group holding the longest matching link.
  const current = useMemo(() => {
    let best: { g: FrameGroup; len: number } | null = null;
    for (const g of groups) for (const i of g.items) if (isActive(path, i.href) && (!best || i.href.length > best.len)) best = { g, len: i.href.length };
    return best?.g ?? null;
  }, [groups, path]);
  const toggleHidden = () => { const v = !hidden; setHidden(v); localStorage.setItem('h1_menu_hidden', v ? '1' : '0'); };

  return (
    <div className="flex min-h-dvh bg-white">
      {open ? <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setOpen(false)} aria-hidden /> : null}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-full max-w-xs shrink-0 flex-col border-r border-slate-200 bg-white transition-transform duration-200 ease-in-out lg:sticky lg:top-0 lg:h-dvh lg:w-64 lg:max-w-none lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'} ${hidden ? 'lg:hidden' : ''}`}
        aria-label={words.menu}>
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
          <Link href="/" className="flex items-center gap-2.5" aria-label="Health1 Connect, home">
            <span className="flex h-12 items-center rounded-md bg-white px-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/health1-logo.webp" alt="Health1" className="h-10 w-auto object-contain" />
            </span>
            <span className="whitespace-nowrap border-l border-slate-200 pl-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Connect</span>
          </Link>
          <button type="button" onClick={() => setOpen(false)} aria-label={words.close} className="-mr-2 inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-500 hover:bg-teal-50 hover:text-slate-900 lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {groups.map((g) => {
            const Icon = ICONS[g.key] ?? Home;
            const on = g === current;
            return (
              <div key={g.key}>
                <Link prefetch={false} href={g.items[0].href} aria-current={on ? 'true' : undefined}
                  className={`group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${on ? 'bg-teal-50 font-semibold text-teal-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}>
                  <Icon className={`h-4 w-4 shrink-0 ${on ? 'text-teal-700' : 'text-slate-500 group-hover:text-slate-900'}`} aria-hidden />
                  <span className="flex-1">{g.label}</span>
                  {on ? <span className="h-1.5 w-1.5 rounded-full bg-teal-700" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5 text-slate-300 lg:hidden" aria-hidden />}
                </Link>
                {/* On a phone the area's screens are listed under it, so one tap reaches any screen. */}
                <ul className="mb-1 ml-10 space-y-0.5 lg:hidden">
                  {g.items.map((i) => (
                    <li key={i.href}><Link prefetch={false} href={i.href} className={`flex min-h-10 items-center rounded-md px-2 text-sm ${isActive(path, i.href) ? 'font-semibold text-teal-700' : 'text-slate-600'}`}>{i.label}</Link></li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>
        <div className="border-t border-slate-200 p-3">
          <div className="flex items-center gap-3 rounded-lg bg-slate-50 p-2">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-200 bg-teal-50 text-xs font-semibold text-teal-700" aria-hidden>{user.initials}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold text-slate-900" data-keep-words>{user.name}</span>
              <span className="block truncate text-[11px] text-slate-500">{user.role}</span>
            </span>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button type="button" onClick={() => setOpen(true)} aria-label={words.menu} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-teal-50 lg:hidden">
              <Menu className="h-5 w-5" />
            </button>
            <button type="button" onClick={toggleHidden} aria-label={hidden ? words.show : words.hide} title={hidden ? words.show : words.hide} className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-teal-50 lg:inline-flex">
              {hidden ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
            </button>
            <Link href="/" className="flex items-center lg:hidden" aria-label="Health1 Connect, home">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/health1-logo.webp" alt="Health1" className="h-8 w-auto object-contain" />
            </Link>
            <button type="button" onClick={() => setFinder(true)} className="relative hidden h-9 w-full max-w-sm items-center rounded-md border border-slate-200 bg-slate-50 pl-9 pr-14 text-left text-xs text-slate-500 transition-colors hover:border-teal-600/40 hover:bg-white sm:flex">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" aria-hidden />
              <span className="truncate">{words.search}</span>
              <span className="pointer-events-none absolute right-2.5 top-1/2 flex h-5 -translate-y-1/2 items-center rounded border border-slate-200 bg-slate-100 px-1.5 font-mono text-[11px] font-medium">Ctrl K</span>
            </button>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setFinder(true)} aria-label={words.search} className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-600 hover:bg-teal-50 sm:hidden">
              <Search className="h-5 w-5" />
            </button>
            <div className="relative" ref={menuRef}>
              <button type="button" onClick={() => setUserMenu((v) => !v)} aria-expanded={userMenu} className="flex items-center gap-2 rounded-lg p-1 transition-colors hover:bg-slate-50">
                <span className="grid h-8 w-8 place-items-center rounded-full border border-slate-200 bg-teal-50 text-[11px] font-semibold text-teal-700" aria-hidden>{user.initials}</span>
                <span className="hidden max-w-40 truncate text-xs font-medium text-slate-900 sm:block" data-keep-words>{user.name}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-500" aria-hidden />
              </button>
              {userMenu ? (
                <div className="absolute right-0 top-full z-50 mt-2 w-[min(20rem,calc(100vw-1.5rem))] rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
                  <p className="text-xs font-semibold" data-keep-words>{user.name}</p>
                  <p className="mt-1 inline-block rounded bg-teal-50 px-1.5 py-0.5 text-[11px] font-semibold text-teal-700">{user.role}</p>
                  <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">{account}</div>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="relative flex-1 px-4 pb-10 pt-5 sm:p-6 lg:p-8">
          {current && current.items.length > 1 && current.items.some((i) => isActive(path, i.href)) ? (
            <div className="-mx-1 mb-6 overflow-x-auto px-1 py-1 [scrollbar-width:none]">
              <div className="inline-flex gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                {current.items.map((i) => {
                  const on = isActive(path, i.href) && !current.items.some((o) => o.href !== i.href && o.href.length > i.href.length && isActive(path, o.href));
                  return (
                    <Link prefetch={false} key={i.href} href={i.href} aria-current={on ? 'page' : undefined}
                      className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${on ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>{i.label}</Link>
                  );
                })}
              </div>
            </div>
          ) : null}
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>

      {finder ? <Finder groups={groups} words={words} onClose={() => setFinder(false)} go={(href) => { setFinder(false); router.push(href); }} /> : null}
    </div>
  );
}

/** Ctrl K: type part of a screen's name and press Enter. */
function Finder({ groups, words, onClose, go }: { groups: FrameGroup[]; words: { search: string; noMatch: string; close: string }; onClose: () => void; go: (href: string) => void }) {
  const [q, setQ] = useState('');
  const [pick, setPick] = useState(0);
  const all = useMemo(() => groups.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label }))), [groups]);
  const hits = all.filter((i) => !q.trim() || `${i.label} ${i.group}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 12);
  useEffect(() => { setPick(0); }, [q]);
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 p-4 pt-[12vh]" onClick={onClose}>
      <div role="dialog" aria-label={words.search} className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-slate-200 px-3">
          <Search className="h-4 w-4 text-slate-500" aria-hidden />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={words.search}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setPick((p) => Math.min(p + 1, hits.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setPick((p) => Math.max(p - 1, 0)); }
              if (e.key === 'Enter' && hits[pick]) go(hits[pick].href);
            }}
            className="h-12 flex-1 border-0 bg-transparent text-base shadow-none focus:shadow-none" />
          <button type="button" onClick={onClose} aria-label={words.close} className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        <ul className="max-h-[60vh] overflow-y-auto p-2">
          {hits.length === 0 ? <li className="p-3 text-sm text-slate-500">{words.noMatch}</li> : hits.map((h, i) => (
            <li key={h.href}>
              <button type="button" onClick={() => go(h.href)} onMouseEnter={() => setPick(i)}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2.5 text-left text-sm ${i === pick ? 'bg-teal-50 text-teal-800' : 'text-slate-700'}`}>
                <span className="font-medium">{h.label}</span><span className="text-xs text-slate-500">{h.group}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
