'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Bell, Building2, ChevronDown, LayoutGrid, Search, UserRound, X } from 'lucide-react';
import Link from '@/components/shared/Link';
import { PageOutline } from '@/components/shared/PageOutline';
import { ICONS } from '@/components/staff/icons';
import { useGoing } from '@/lib/going';
import type { NavGroup, NavItem } from '@/lib/menu';
import { place, plain, sexAge } from '@/lib/line';
import { isHot } from './Line';
import { cx } from './ui';

export type Pulse = { stops: Record<string, { n: number; late: number }>; late: number; mine: { now: number; late: number; up: number }; prepared?: number; at: string };
type Finder = { href: string; label: string; help: string };
type Found = { person_id: string; name: string; h1: string; age: number | null; sex: string | null; city: string | null; ticket: string | null; now?: { kind: string; state: string } | null };

const NavIcon = ({ name, className }: { name: string; className: string }) => { const I = ICONS[name] ?? LayoutGrid; return <I className={className} aria-hidden />; };
const under = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'));
/** Screens that use the whole width: lists, boards and the chart. Forms and settings keep a readable width. */
const WIDE = new Set(['/', '/work', '/road', '/slipping', '/leads', '/appointments', '/opd', '/diagnostics', '/cases', '/cashless', '/beds', '/inpatients', '/ot', '/discharge', '/followups', '/ai', '/leaks', '/admissions']);
const isWide = (path: string) => WIDE.has(path) || /^\/people\/[0-9a-f-]{36}$/.test(path);

/** One stop of the menu's line: the dot stands on it, red when something there is late. */
function StopDot({ on, late, first, last }: { on: boolean; late: boolean; first: boolean; last: boolean }) {
  return (
    <span className="relative flex w-4 shrink-0 items-center justify-center self-stretch" aria-hidden>
      <span className={cx('absolute left-1/2 w-0.5 -translate-x-1/2 bg-teal-600/70', first ? 'top-1/2' : 'top-0', last ? 'bottom-1/2' : 'bottom-0')} />
      <span className={cx('relative rounded-full border-2', on ? 'h-3.5 w-3.5 border-brand bg-brand' : late ? 'h-2.5 w-2.5 border-red-600 bg-red-600' : 'h-2.5 w-2.5 border-brand bg-white')} />
    </span>
  );
}

/** Which numbers stand beside a menu entry, from the pulse of the hospital. */
const countOf = (p: Pulse | null, i: NavItem): { n: number; late: number } | null => (!p ? null : i.stop ? p.stops[i.key] ?? { n: 0, late: 0 } : i.key === 'work' ? { n: p.mine.now, late: p.mine.late } : i.key === 'slipping' ? { n: p.late, late: p.late } : i.key === 'ai' ? { n: p.prepared ?? 0, late: 0 } : null);

function Entries({ groups, on, pulse, big }: { groups: NavGroup[]; on: string; pulse: Pulse | null; big?: boolean }) {
  return <>{groups.map((g, gi) => (
    <div key={g.key} className={gi > 0 ? 'mt-3' : ''}>
      {g.label ? <p className="px-2 pb-1 text-xs font-medium text-slate-500">{g.label}</p> : null}
      <ul>{g.items.map((i, x) => {
        const cur = i.key === on; const c = countOf(pulse, i);
        return <li key={i.key}><Link href={i.href} aria-current={cur ? 'page' : undefined} className={cx('flex items-center gap-2 rounded-md px-2', big ? 'h-[46px] text-name' : 'h-8 text-grid', cur ? 'bg-teal-50 font-semibold text-teal-900' : 'text-slate-700 hover:bg-slate-50')}>
          {i.stop ? <StopDot on={cur} late={Boolean(c && isHot(c))} first={x === 0} last={x === g.items.length - 1} /> : <NavIcon name={i.icon} className={cx('shrink-0', big ? 'h-5 w-5' : 'h-4 w-4', cur ? 'text-brand' : 'text-slate-500')} />}
          <span className="min-w-0 flex-1 truncate">{i.label}</span>
          {c ? <span className={cx('text-xs tabular-nums', c.late && !i.stop ? 'font-semibold text-red-700' : 'text-slate-500')} data-keep-words title={c.late ? `${c.late} late` : undefined}>{c.n.toLocaleString('en-IN')}</span> : null}
        </Link></li>;
      })}</ul>
    </div>))}</>;
}

export function HqFrame({ groups, finder, canFind, user, hospital, first, role, centre, picker, account, children }: {
  groups: NavGroup[]; finder: Finder[]; canFind: boolean; user: { name: string; role: string; initials: string }; hospital: string; first: Pulse | null; role: string | null; centre: string | null; picker: React.ReactNode; account: React.ReactNode; children: React.ReactNode;
}) {
  const at = usePathname() ?? '/'; const going = useGoing(); const path = going ?? at; const wall = useSearchParams()?.get('wall') === '1';
  const [slow, setSlow] = useState(false); const [find, setFind] = useState(false); const [menu, setMenu] = useState(false); const [me, setMe] = useState(false); const [pulse, setPulse] = useState(first); const [live, setLive] = useState(true); const meRef = useRef<HTMLDivElement>(null);
  const beat = useCallback(async () => {
    try { const r = await fetch(`/api/pulse?${new URLSearchParams({ ...(role ? { role } : {}), ...(centre ? { centre } : {}) })}`, { cache: 'no-store' }); if (r.ok) { setPulse((await r.json()) as Pulse); setLive(true); } else setLive(false); } catch { setLive(false); }
  }, [role, centre]);
  useEffect(() => { setPulse(first); }, [first]);
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') void beat(); }; const t = setInterval(tick, 60_000);
    window.addEventListener('h1:changed', tick); return () => { clearInterval(t); window.removeEventListener('h1:changed', tick); };
  }, [beat]);
  useEffect(() => { setFind(false); setMenu(false); setMe(false); }, [path]);
  useEffect(() => { setSlow(false); if (!going) return; const t = setTimeout(() => setSlow(true), 180); return () => clearTimeout(t); }, [going]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFind((v) => !v); } if (e.key === 'Escape') { setFind(false); setMenu(false); setMe(false); } };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { if (!me) return; const off = (e: MouseEvent) => { if (meRef.current && !meRef.current.contains(e.target as Node)) setMe(false); }; document.addEventListener('mousedown', off); return () => document.removeEventListener('mousedown', off); }, [me]);

  const items = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const on = useMemo(() => { if (under(path, '/do')) return 'work'; let best: { key: string; len: number } | null = null; for (const i of items) for (const h of [i.href, i.also]) if (h && under(path, h) && (!best || h.length > best.len)) best = { key: i.key, len: h.length }; return best?.key ?? (under(path, '/people') || path === '/' ? '' : 'more'); }, [items, path]);
  if (wall) return <>{children}</>;
  const bar = items.slice(0, 1).concat(items.filter((i, n) => n > 0 && (i.stop || i.key === 'day'))).slice(0, 4); const up = pulse?.mine.up ?? 0;
  const more: NavItem = { key: 'more', href: '/more', label: 'All screens', icon: 'more' };

  return (
    <div className="dense flex min-h-dvh bg-ground">
      <aside className="sticky top-0 hidden h-dvh w-[208px] shrink-0 flex-col border-r border-line bg-white lg:flex print:hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <Link href="/" className="flex h-[56px] shrink-0 items-center gap-2.5 border-b border-line px-4" aria-label="Health1 Connect"><img src="/health1-logo.webp" alt="Health1" className="h-8 w-auto" /><span className="border-l border-slate-300 pl-2.5 text-head font-semibold text-slate-700">Connect</span></Link>
        <nav className="min-h-0 flex-1 overflow-y-auto px-2 py-2" aria-label="Main"><Entries groups={groups} on={on} pulse={pulse} /><div className="mt-3 border-t border-line pt-2"><Entries groups={[{ key: 'more', label: null, items: [more] }]} on={on} pulse={null} /></div></nav>
        <div className="flex items-center gap-2.5 border-t border-line px-3 py-2.5"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand text-xs font-semibold text-white" aria-hidden>{user.initials}</span><span className="min-w-0"><span className="block truncate text-grid font-semibold" data-keep-words>{plain(user.name)}</span><span className="block truncate text-xs text-slate-500">{user.role}</span></span></div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-[56px] shrink-0 items-center gap-2 border-b border-line bg-white px-3 sm:gap-3 sm:px-4 print:hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <Link href="/" className="shrink-0 lg:hidden" aria-label="Health1 Connect"><img src="/health1-logo.webp" alt="Health1" className="h-8 w-auto" /></Link>
          {picker ?? <span className="hidden h-9 items-center gap-2 rounded-md border border-line px-3 text-grid font-semibold sm:flex" data-keep-words><Building2 className="h-4 w-4 text-brand" aria-hidden />{place(hospital)}</span>}
          <button type="button" onClick={() => setFind(true)} className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-md border border-slate-300 bg-slate-50 px-3 text-left text-grid text-slate-600 hover:border-brand sm:h-9 sm:max-w-[30rem]"><Search className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">Find a patient or a screen</span><kbd className="ml-auto hidden shrink-0 whitespace-nowrap rounded border border-slate-300 bg-white px-1.5 font-sans text-tiny text-slate-500 md:block">Ctrl K</kbd></button>
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <span className="hidden items-center gap-1.5 text-xs text-slate-600 xl:flex" role="status"><span className={cx('h-2 w-2 rounded-full', live ? 'bg-emerald-600' : 'bg-amber-500')} aria-hidden /><span>{live ? 'Live' : 'No connection'}</span></span>
            {up > 0 ? <Link href="/work?view=up" className="relative grid h-10 w-10 place-items-center rounded-md text-slate-600 hover:bg-slate-100 sm:h-9 sm:w-9" aria-label="Sent up to you"><Bell className="h-[18px] w-[18px]" aria-hidden /><span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-tiny font-semibold text-white" data-keep-words>{up > 99 ? '99+' : up}</span></Link> : null}
            <div className="relative" ref={meRef}>
              <button type="button" onClick={() => setMe((v) => !v)} aria-expanded={me} aria-label={plain(user.name)} className="flex h-10 items-center gap-1 rounded-md px-1 hover:bg-slate-50 sm:h-9"><span className="grid h-8 w-8 place-items-center rounded-full bg-brand text-xs font-semibold text-white" aria-hidden>{user.initials}</span><ChevronDown className="hidden h-4 w-4 text-slate-500 sm:block" aria-hidden /></button>
              {me ? <div className="absolute right-0 top-full z-50 mt-1.5 w-[min(19rem,calc(100vw-1.5rem))] rounded-lg border border-line bg-white p-3.5 shadow-lg"><p className="text-head font-semibold" data-keep-words>{plain(user.name)}</p><p className="text-xs text-slate-600">{user.role}</p><div className="mt-3 space-y-3 border-t border-line pt-3">{account}</div></div> : null}
            </div>
          </div>
        </header>
        <main aria-busy={slow} className={cx('flex-1 px-3 pb-24 pt-3 sm:px-4 sm:pt-4 lg:pb-6 print:p-0', !isWide(path) && 'mx-auto w-full max-w-6xl')}>{slow && going !== at ? <PageOutline /> : null}<div className={slow ? (going === at ? 'opacity-50 transition-opacity' : 'hidden') : undefined}>{children}</div></main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden" aria-label="Main">
        <ul className="mx-auto flex max-w-xl">{bar.map((i) => { const cur = i.key === on; const c = countOf(pulse, i); return <li key={i.key} className="min-w-0 flex-1"><Link href={i.href} aria-current={cur ? 'page' : undefined} className={cx('flex h-16 flex-col items-center justify-center gap-0.5 text-tiny', cur ? 'font-semibold text-teal-900' : 'text-slate-600')}><span className={cx('relative grid h-7 w-12 place-items-center rounded-full', cur && 'bg-teal-100')}><NavIcon name={i.icon} className="h-5 w-5" />{c && (i.stop ? isHot(c) : c.late > 0) ? <span className="absolute right-1.5 top-0.5 h-2 w-2 rounded-full bg-red-600" aria-hidden /> : null}</span><span className="max-w-full truncate">{i.label}</span></Link></li>; })}
          <li className="min-w-0 flex-1"><button type="button" onClick={() => setMenu(true)} className="flex h-16 w-full flex-col items-center justify-center gap-0.5 text-tiny text-slate-600"><span className="grid h-7 w-12 place-items-center"><LayoutGrid className="h-5 w-5" aria-hidden /></span><span>Menu</span></button></li></ul>
      </nav>
      {menu ? <div className="fixed inset-0 z-[55] overflow-y-auto bg-white p-3 lg:hidden" role="dialog" aria-label="Menu"><div className="mb-2 flex items-center justify-between"><p className="px-2 text-name font-semibold">Menu</p><button type="button" onClick={() => setMenu(false)} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-md text-slate-600"><X className="h-5 w-5" aria-hidden /></button></div><Entries groups={[...groups, { key: 'more', label: null, items: [more] }]} on={on} pulse={pulse} big /></div> : null}
      {find ? <FinderBox screens={finder} canFind={canFind} onClose={() => setFind(false)} /> : null}
    </div>
  );
}

/** One box for everything: patients as they are typed, by name, mobile or Health1 ID, and screens by their name. */
function FinderBox({ screens, canFind, onClose }: { screens: Finder[]; canFind: boolean; onClose: () => void }) {
  const router = useRouter(); const [q, setQ] = useState(''); const [pick, setPick] = useState(0); const [found, setFound] = useState<Found[]>([]); const [busy, setBusy] = useState(false); const text = q.trim();
  useEffect(() => {
    if (!canFind || text.length < 3) { setFound([]); setBusy(false); return; } let on = true; setBusy(true);
    const t = setTimeout(() => { fetch(`/api/patients?q=${encodeURIComponent(text)}`, { cache: 'no-store' }).then((r) => r.json()).then((d) => { if (on) setFound((d.rows ?? []) as Found[]); }).catch(() => undefined).finally(() => { if (on) setBusy(false); }); }, 200);
    return () => { on = false; clearTimeout(t); };
  }, [text, canFind]);
  const pages = useMemo(() => { const low = text.toLowerCase(); return screens.filter((x) => !low || x.label.toLowerCase().includes(low) || x.help.toLowerCase().includes(low)).slice(0, text ? 5 : 9); }, [screens, text]);
  const hits = useMemo(() => [...found.map((f) => ({ href: `/people/${f.person_id}` })), ...(canFind && text.length > 1 ? [{ href: `/people?q=${encodeURIComponent(text)}` }] : []), ...pages], [found, pages, canFind, text]);
  useEffect(() => { setPick(0); }, [q, found.length]);
  const go = (href: string) => { onClose(); router.push(href); }; const row = (i: number) => cx('flex w-full items-center gap-3 rounded-md px-3 py-2 text-left', i === pick ? 'bg-teal-50' : '');
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-ink-950/40 p-3 pt-[8vh]" onClick={onClose}>
      <div role="dialog" aria-label="Find a patient or a screen" className="w-full max-w-xl overflow-hidden rounded-lg bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line pl-3.5 pr-1.5"><Search className={cx('h-4 w-4 shrink-0 text-slate-500', busy && 'animate-pulse')} aria-hidden />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, mobile or Health1 ID" aria-label="Name, mobile or Health1 ID" onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setPick((p) => Math.min(p + 1, hits.length - 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setPick((p) => Math.max(p - 1, 0)); } if (e.key === 'Enter' && hits[pick]) { e.preventDefault(); go(hits[pick].href); } }} className="h-12 min-w-0 flex-1 border-0 bg-transparent text-base shadow-none outline-none focus:!shadow-none" />
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" aria-hidden /></button></div>
        <ul className="max-h-[62vh] overflow-y-auto p-1.5">
          {found.map((f, i) => <li key={f.person_id}><button type="button" onClick={() => go(`/people/${f.person_id}`)} onMouseEnter={() => setPick(i)} className={row(i)}><UserRound className="h-4 w-4 shrink-0 text-slate-500" aria-hidden /><span className="min-w-0 flex-1" data-keep-words><span className="block truncate text-head"><b className="font-semibold">{f.name}</b> <span className="text-xs text-slate-500">{sexAge(f.age, f.sex)}</span></span><span className="block truncate text-xs text-slate-500">{[f.h1, f.city].filter(Boolean).join(', ')}</span></span>{f.ticket ? <span className="shrink-0 rounded bg-slate-100 px-1.5 text-xs" data-keep-words>{f.ticket}</span> : f.now?.state ? <span className="shrink-0 text-xs text-slate-600">{f.now.state}</span> : null}</button></li>)}
          {canFind && text.length > 1 ? <li><button type="button" onClick={() => go(`/people?q=${encodeURIComponent(text)}`)} onMouseEnter={() => setPick(found.length)} className={row(found.length)}><Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden /><span className="text-head">All patients like <span className="font-semibold" data-keep-words>{text}</span></span></button></li> : null}
          {pages.map((s, k) => { const i = found.length + (canFind && text.length > 1 ? 1 : 0) + k; return <li key={s.href}><button type="button" onClick={() => go(s.href)} onMouseEnter={() => setPick(i)} className={row(i)}><LayoutGrid className="h-4 w-4 shrink-0 text-slate-400" aria-hidden /><span className="min-w-0 flex-1"><span className="block text-head font-medium">{s.label}</span>{s.help ? <span className="block truncate text-xs text-slate-500">{s.help}</span> : null}</span></button></li>; })}
          {hits.length === 0 ? <li className="p-3 text-head text-slate-600">Nothing with that name.</li> : null}
        </ul>
      </div>
    </div>
  );
}
