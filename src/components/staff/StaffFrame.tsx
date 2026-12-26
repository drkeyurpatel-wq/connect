'use client';

import Link from '@/components/shared/Link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, LayoutGrid, Search, X } from 'lucide-react';
import { PageOutline } from '@/components/shared/PageOutline';
import { useGoing } from '@/lib/going';
import { ICONS } from './icons';
import type { MenuItem } from '@/lib/menu';

export type FrameWords = { more: string; find: string; look: string; close: string; screens: string; noMatch: string; menu: string };
type Finder = { href: string; label: string; help: string };

const under = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'));

/**
 * The staff frame, in the Health1 HRMS look: a white side menu on a computer, and the same few entries as a bar at the bottom of a
 * phone, where a thumb reaches them. It stays in place while screens change. The top bar finds a patient, or a screen by name.
 */
export function StaffFrame({ menu, finder, canFind, user, account, tools, words, children }: {
  menu: MenuItem[]; finder: Finder[]; canFind: boolean;
  user: { name: string; role: string; initials: string };
  account: React.ReactNode; tools: React.ReactNode; words: FrameWords; children: React.ReactNode;
}) {
  const at = usePathname() ?? '/';
  const going = useGoing(); const path = going ?? at;
  const [slow, setSlow] = useState(false);
  const wall = useSearchParams()?.get('wall') === '1';
  const [find, setFind] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setUserMenu(false); setFind(false); }, [path]);
  // The menu follows a tap at once. When the screen itself takes longer than a blink, its outline shows; another tab of the same screen only fades.
  useEffect(() => {
    setSlow(false);
    if (!going) return;
    const t = setTimeout(() => setSlow(true), 180);
    return () => clearTimeout(t);
  }, [going]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFind((v) => !v); }
      if (e.key === 'Escape') { setUserMenu(false); setFind(false); }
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

  // The entry this screen belongs to; a screen that is not in the short menu belongs to More.
  const current = useMemo(() => {
    if (under(path, '/do')) return menu.find((m) => m.key === 'work' || m.key === 'day')?.key ?? 'more';
    let best: { key: string; len: number } | null = null;
    for (const m of menu) for (const h of [m.href, m.also]) if (h && under(path, h) && (!best || h.length > best.len)) best = { key: m.key, len: h.length };
    return best?.key ?? (path === '/' ? menu[0]?.key : 'more');
  }, [menu, path]);

  if (wall) return <>{children}</>;
  const bottom = menu.slice(0, 4);
  const inBottom = bottom.some((m) => m.key === current);

  return (
    <div className="flex min-h-dvh bg-white">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex" aria-label={words.menu}>
        <Link href="/" className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-4" aria-label="Health1 Connect">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/health1-logo.webp" alt="Health1" className="h-10 w-auto object-contain" />
          <span className="border-l border-slate-200 pl-2.5 text-sm font-semibold text-slate-500">Connect</span>
        </Link>
        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <ul className="space-y-1">
            {menu.map((m) => <li key={m.key}><SideLink item={m} on={m.key === current} /></li>)}
          </ul>
          <div className="mt-3 border-t border-slate-200 pt-3"><SideLink item={{ key: 'more', href: '/more', also: null, label: words.more, short: words.more, icon: 'more' }} on={current === 'more'} /></div>
        </nav>
        <div className="border-t border-slate-200 px-4 py-3">
          <p className="truncate text-sm font-semibold text-slate-900" data-keep-words>{user.name}</p>
          <p className="truncate text-sm text-slate-500">{user.role}</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 sm:h-16 sm:gap-3 sm:px-6 print:hidden">
          <Link href="/" className="shrink-0 lg:hidden" aria-label="Health1 Connect">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/health1-logo.webp" alt="Health1" className="h-8 w-auto object-contain" />
          </Link>
          <button type="button" onClick={() => setFind(true)} className="ml-auto flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:border-teal-700 sm:ml-0 sm:w-full sm:max-w-md sm:justify-start sm:gap-2.5 sm:px-3.5" aria-label={words.find}>
            <Search className="h-5 w-5 shrink-0" aria-hidden />
            <span className="hidden flex-1 truncate text-left text-base sm:block">{words.find}</span>
            <kbd className="hidden rounded border border-slate-200 bg-slate-50 px-1.5 font-sans text-xs text-slate-500 md:block">Ctrl K</kbd>
          </button>
          <div className="flex items-center gap-2 sm:ml-auto">{tools}
            <div className="relative" ref={menuRef}>
              <button type="button" onClick={() => setUserMenu((v) => !v)} aria-expanded={userMenu} aria-label={user.name} className="flex h-11 items-center gap-1.5 rounded-lg px-1 hover:bg-slate-50">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-teal-700 text-sm font-semibold text-white" aria-hidden>{user.initials}</span>
                <ChevronDown className="hidden h-4 w-4 text-slate-500 sm:block" aria-hidden />
              </button>
              {userMenu ? (
                <div className="absolute right-0 top-full z-50 mt-2 w-[min(20rem,calc(100vw-1.5rem))] rounded-xl border border-slate-200 bg-white p-4 shadow-lg">
                  <p className="font-semibold" data-keep-words>{user.name}</p>
                  <p className="text-sm text-slate-600">{user.role}</p>
                  <div className="mt-4 space-y-4 border-t border-slate-200 pt-4">{account}</div>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main aria-busy={slow} className="flex-1 px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-7 print:p-0"><div className="mx-auto max-w-6xl">{slow && going !== at ? <PageOutline /> : null}<div className={slow ? going === at ? 'opacity-50 transition-opacity' : 'hidden' : undefined}>{children}</div></div></main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden" aria-label={words.menu}>
        <ul className="mx-auto flex max-w-xl">
          {bottom.map((m) => <li key={m.key} className="min-w-0 flex-1"><BottomLink item={m} on={m.key === current} /></li>)}
          <li className="min-w-0 flex-1"><BottomLink item={{ key: 'more', href: '/more', also: null, label: words.more, short: words.more, icon: 'more' }} on={!inBottom} /></li>
        </ul>
      </nav>

      {find ? <FinderBox screens={finder} canFind={canFind} words={words} onClose={() => setFind(false)} /> : null}
    </div>
  );
}

function SideLink({ item, on }: { item: MenuItem; on: boolean }) {
  const Icon = item.icon === 'more' ? LayoutGrid : ICONS[item.icon] ?? LayoutGrid;
  return (
    <Link href={item.href} aria-current={on ? 'page' : undefined}
      className={`flex min-h-12 items-center gap-3 rounded-lg px-3 text-base ${on ? 'bg-teal-50 font-semibold text-teal-800' : 'font-medium text-slate-700 hover:bg-slate-50'}`}>
      <Icon className={`h-5 w-5 shrink-0 ${on ? 'text-teal-700' : 'text-slate-500'}`} aria-hidden />{item.label}
    </Link>
  );
}

function BottomLink({ item, on }: { item: MenuItem; on: boolean }) {
  const Icon = item.icon === 'more' ? LayoutGrid : ICONS[item.icon] ?? LayoutGrid;
  return (
    <Link href={item.href} aria-current={on ? 'page' : undefined}
      className={`flex h-16 flex-col items-center justify-center gap-1 text-xs leading-none tracking-tight ${on ? 'font-semibold text-teal-800' : 'font-medium text-slate-600'}`}>
      <span className={`grid h-7 w-14 place-items-center rounded-full ${on ? 'bg-teal-100' : ''}`}><Icon className="h-5 w-5" aria-hidden /></span>
      <span className="max-w-full truncate">{item.short}</span>
    </Link>
  );
}

/** One box for both: type a name, mobile or Health1 ID and press Enter to look in the patients, or pick a screen by its name. */
function FinderBox({ screens, canFind, words, onClose }: { screens: Finder[]; canFind: boolean; words: FrameWords; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [pick, setPick] = useState(0);
  const text = q.trim();
  const hits = useMemo(() => {
    const low = text.toLowerCase();
    const s = screens.filter((x) => !low || x.label.toLowerCase().includes(low) || x.help.toLowerCase().includes(low)).slice(0, text ? 5 : 8);
    return [...(canFind && text.length > 1 ? [{ href: `/people?q=${encodeURIComponent(text)}`, label: text, help: '', patient: true }] : []), ...s.map((x) => ({ ...x, patient: false }))];
  }, [screens, text, canFind]);
  useEffect(() => { setPick(0); }, [q]);
  const go = (href: string) => { onClose(); router.push(href); };
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-slate-900/40 p-3 pt-[8vh]" onClick={onClose}>
      <div role="dialog" aria-label={words.find} className="w-full max-w-xl overflow-hidden rounded-xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-slate-200 pl-4 pr-2">
          <Search className="h-5 w-5 shrink-0 text-slate-500" aria-hidden />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={words.look} aria-label={words.look}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setPick((p) => Math.min(p + 1, hits.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setPick((p) => Math.max(p - 1, 0)); }
              if (e.key === 'Enter' && hits[pick]) { e.preventDefault(); go(hits[pick].href); }
            }}
            className="h-14 min-w-0 flex-1 border-0 bg-transparent text-lg shadow-none outline-none focus:!shadow-none" />
          <button type="button" onClick={onClose} aria-label={words.close} className="grid h-11 w-11 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        <ul className="max-h-[60vh] overflow-y-auto p-2">
          {hits.length === 0 ? <li className="p-4 text-base text-slate-600">{words.noMatch}</li> : hits.map((h, i) => (
            <li key={h.href}>
              <button type="button" onClick={() => go(h.href)} onMouseEnter={() => setPick(i)} className={`flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${i === pick ? 'bg-teal-50' : ''}`}>
                <span className="min-w-0 flex-1">
                  {h.patient ? <><span className="block text-sm text-slate-600">{words.find}</span><span className="block truncate text-lg font-semibold" data-keep-words>{h.label}</span></>
                    : <><span className="block text-base font-medium">{h.label}</span><span className="block truncate text-sm text-slate-600">{h.help}</span></>}
                </span>
                <ArrowRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
