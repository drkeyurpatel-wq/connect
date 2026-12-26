'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Bell, BrainCircuit, Building2, ChevronDown, ChevronRight, LayoutGrid, MapPin, Search, Siren, UserRound, X } from 'lucide-react';
import Link from '@/components/shared/Link';
import { PageOutline } from '@/components/shared/PageOutline';
import { ICONS } from '@/components/staff/icons';
import { useGoing } from '@/lib/going';
import { EXAMPLES } from '@/lib/ask';
import { alertHref, alertWords, minutesTo, type Alert } from '@/lib/coming';
import { span } from '@/lib/due';
import { formatRupeesShort } from '@/lib/format';
import type { NavGroup, NavItem } from '@/lib/menu';
import type { AskAnswer, AskReply } from '@/app/api/ask/route';
import { pickCentre } from '@/components/shared/filter-actions';
import { place, plain, sexAge } from '@/lib/line';
import { poll } from '@/lib/presence';
import { IdleLock } from './IdleLock';
import { SendKept } from './SendKept';
import { isHot } from './Line';
import { useNow } from './live';
import { cx } from './ui';

export type Pulse = { stops: Record<string, { n: number; late: number }>; late: number; mine: { now: number; late: number; up: number; /** Patients to speak to who are in the hospital now. */ here?: number }; prepared?: number; /** What must interrupt this desk now. */ alerts?: Alert[]; at: string };
type Finder = { href: string; label: string; help: string };
type Found = { person_id: string; name: string; h1: string; age: number | null; sex: string | null; city: string | null; ticket: string | null; died_on?: string | null; now?: { kind: string; state: string } | null };

const NavIcon = ({ name, className }: { name: string; className: string }) => { const I = ICONS[name] ?? LayoutGrid; return <I className={className} aria-hidden />; };
const under = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'));
/** Screens that use the whole width: lists, boards and the chart. Forms and settings keep a readable width. */
const WIDE = new Set(['/', '/grievances/new', '/inpatients/handover', '/work', '/road', '/slipping', '/leads', '/appointments', '/opd', '/opd/walk-in', '/diagnostics', '/cases', '/cashless', '/beds', '/beds/forecast', '/board', '/more', '/rounds', '/inpatients', '/ot', '/ot/new', '/discharge', '/followups', '/ai', '/leaks', '/admissions', '/packages', '/calls', '/grievances', '/complaints', '/cashless/answers', '/appointments/day', '/cases/lost', '/leads/closed', '/followups/done', '/diagnostics/done', '/loyalty', '/network', '/inbox', '/surveys', '/marketing/reviews', '/visitors', '/camps', '/home-care', '/opinions', '/appointments/new', '/leads/new', '/people', '/people/new', '/admissions/direct', '/daycare/new', '/health-checks/new', '/cockpit/late', '/huddle', '/cockpit', '/cockpit/digest', '/cockpit/consultants', '/cockpit/list', '/reports', '/marketing', '/marketing/leads', '/marketing/pages', '/scoreboard', '/knowledge', '/daycare', '/health-checks', '/launches', '/events', '/calls/agents', '/calls/import', '/calls/recordings', '/leads/import', '/packages/import', '/network/referrers/new', '/network/accounts/new', '/events/new', '/marketing/reviews/new']);
const isWide = (path: string) => WIDE.has(path) || path.startsWith('/settings') || /^\/opd\/[0-9a-f-]{36}$/.test(path) || /^\/(cases\/[0-9a-f-]{36}\/checklist|beds\/keep\/[0-9a-f-]{36}|inpatients\/[0-9a-f-]{36}\/links|people\/[0-9a-f-]{36}\/journey|network\/(?:referrers|accounts)\/[0-9a-f-]{36}\/edit|marketing\/reviews\/[0-9a-f-]{36}|events\/[0-9a-f-]{36}\/[a-z].*)$/.test(path) || /^\/(people|cases|inpatients|leads|appointments|beds|followups|grievances|calls|surveys|camps|network\/referrers|network\/accounts|marketing|cockpit\/consultants|daycare|health-checks|knowledge|launches|loyalty|home-care|inbox|opinions|events|do)\/[0-9a-f-]{36}$/.test(path);

/** One stop of the menu's line: the dot stands on it, red when something there is late. */
function StopDot({ on, late, first, last }: { on: boolean; late: boolean; first: boolean; last: boolean }) {
  return (
    <span className="relative flex w-4 shrink-0 items-center justify-center self-stretch" aria-hidden>
      <span className={cx('absolute left-1/2 w-0.5 -translate-x-1/2 bg-teal-600/70', first ? 'top-1/2' : 'top-0', last ? 'bottom-1/2' : 'bottom-0')} />
      <span className={cx('relative rounded-full border-2', on ? 'h-3.5 w-3.5 border-brand bg-brand' : late ? 'h-2.5 w-2.5 border-red-600 bg-red-600' : 'h-2.5 w-2.5 border-brand bg-white')} />
    </span>
  );
}

/** What cannot wait stands as a red line on every screen of the desk until somebody has dealt with it: an emergency on its way, one that never came, a critical result. */
function Alerts({ rows, at }: { rows: Alert[]; at: string }) {
  const now = useNow(at); const box = useRef<HTMLDivElement>(null); /** A phone shows the most urgent line, a computer the first three; the others when asked. */ const [all, setAll] = useState(false); const more = rows.length - 3;
  // Panels that stay in view while scrolling start below the red line, however many lines it has.
  useEffect(() => {
    const el = box.current; if (!el) return; const root = document.documentElement; const put = () => root.style.setProperty('--alerts', `${el.offsetHeight}px`); put(); const ro = new ResizeObserver(put); ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty('--alerts'); };
  }, []);
  return (
    <div ref={box} role="alert" className={cx('sticky top-[56px] z-20 divide-y divide-red-800 bg-red-700 text-white print:hidden', all && 'max-h-[45vh] overflow-y-auto')}>{rows.map((a, i) => { const w = alertWords(a.title); const m = minutesTo(a.at, now); return (
      <Link key={a.id} href={alertHref(a)} className={cx('min-h-11 items-center gap-2.5 px-3 py-1.5 text-grid hover:bg-red-800 focus-visible:!outline-white sm:px-4 lg:min-h-9', all || i === 0 ? 'flex' : i < 3 ? 'hidden sm:flex' : 'hidden')}>
        <Siren className="h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0 flex-1 leading-snug"><b className="font-semibold">{a.practice ? <><span>Practice</span>: </> : null}<span>{w.head}</span>{w.rest ? <span data-keep-words>: {w.rest}</span> : null}</b><span data-keep-words>, {plain(a.name)}{a.ticket && !a.title.includes(a.ticket) ? `, ${a.ticket}` : ''}</span></span>
        <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums">{Math.abs(m) < 1 ? <span>now</span> : m > 0 ? <><span>in</span> <span data-keep-words>{span(m * 60_000)}</span></> : <><span data-keep-words>{span(-m * 60_000)}</span> <span>late</span></>}</span><ChevronRight className="h-4 w-4 shrink-0" aria-hidden /></Link>); })}
      {rows.length > 1 && !all ? <button type="button" onClick={() => setAll(true)} className={cx('flex min-h-9 w-full items-center gap-1.5 px-3 text-xs font-semibold hover:bg-red-800 focus-visible:!outline-white sm:px-4', more < 1 && 'sm:hidden')}><ChevronDown className="h-3.5 w-3.5" aria-hidden /><span className="sm:hidden" data-keep-words>{rows.length - 1}</span>{more > 0 ? <span className="hidden sm:inline" data-keep-words>{more}</span> : null} <span>more like this</span></button> : null}</div>
  );
}

/** Which numbers stand beside a menu entry, from the pulse of the hospital. */
const countOf = (p: Pulse | null, i: NavItem): { n: number; late: number } | null => (!p ? null : i.stop ? p.stops[i.key] ?? { n: 0, late: 0 } : i.key === 'work' ? { n: p.mine.now, late: p.mine.now > 0 ? p.mine.late : 0 } : i.key === 'slipping' ? { n: p.late, late: p.late } : i.key === 'ai' ? { n: p.prepared ?? 0, late: 0 } : null);

function Entries({ groups, on, pulse, big }: { groups: NavGroup[]; on: string; pulse: Pulse | null; big?: boolean }) {
  const here = pulse?.mine.here ?? 0;
  return <>{groups.map((g, gi) => (
    <div key={g.key} className={gi > 0 ? 'mt-3' : ''}>
      {g.label ? <p className="px-2 pb-1 text-xs font-medium text-slate-500">{g.label}</p> : null}
      <ul>{g.items.map((i, x) => {
        const cur = i.key === on; const c = countOf(pulse, i);
        return <li key={i.key}><Link href={i.href} aria-current={cur ? 'page' : undefined} className={cx('flex items-center gap-2 rounded-md px-2', big ? 'h-[46px] text-name' : 'h-8 text-grid', cur ? 'bg-teal-50 font-semibold text-teal-900' : 'text-slate-700 hover:bg-slate-50')}>
          {i.stop ? <StopDot on={cur} late={Boolean(c && isHot(c))} first={x === 0} last={x === g.items.length - 1} /> : <NavIcon name={i.icon} className={cx('shrink-0', big ? 'h-5 w-5' : 'h-4 w-4', cur ? 'text-brand' : 'text-slate-500')} />}
          <span className="min-w-0 flex-1 truncate">{i.label}</span>
          {i.key === 'work' && here > 0 ? <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1 text-xs font-semibold tabular-nums text-emerald-900" title="Patients to speak to who are in the hospital now"><MapPin className="h-3 w-3" aria-hidden /><span data-keep-words>{here}</span><span className="sr-only">in the hospital now</span></span> : null}
          {c ? <span className={cx('text-xs tabular-nums', c.late && !i.stop ? 'font-semibold text-red-700' : 'text-slate-500')} data-keep-words title={c.late ? `${c.late} late` : undefined}>{c.n.toLocaleString('en-IN')}</span> : null}
        </Link></li>;
      })}</ul>
    </div>))}</>;
}

export function HqFrame({ groups, finder, canFind, user, hospital, first, role, centre, idle, picker, account, children }: {
  groups: NavGroup[]; finder: Finder[]; canFind: boolean; user: { name: string; role: string; /** The hospital of that role, or all of them. */ at: string; initials: string }; hospital: string; first: Pulse | null; role: string | null; centre: string | null; /** Minutes without a touch before the screen locks. */ idle: number; picker: React.ReactNode; account: React.ReactNode; children: React.ReactNode;
}) {
  const at = usePathname() ?? '/'; const going = useGoing(); const path = going ?? at; const wall = useSearchParams()?.get('wall') === '1';
  const [slow, setSlow] = useState(false); const [find, setFind] = useState(false); const [menu, setMenu] = useState(false); const [me, setMe] = useState(false); const [pulse, setPulse] = useState(first); const [live, setLive] = useState(true); const meRef = useRef<HTMLDivElement>(null);
  const beat = useCallback(async () => {
    try { const r = await poll(`/api/pulse?${new URLSearchParams({ ...(role ? { role } : {}), ...(centre ? { centre } : {}) })}`); if (r.ok) { setPulse((await r.json()) as Pulse); setLive(true); } else setLive(false); } catch { setLive(false); }
  }, [role, centre]);
  useEffect(() => { setPulse(first); }, [first]);
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') void beat(); }; const t = setInterval(tick, 60_000);
    window.addEventListener('h1:changed', tick); return () => { clearInterval(t); window.removeEventListener('h1:changed', tick); };
  }, [beat]);
  useEffect(() => { setFind(false); setMenu(false); setMe(false); }, [path, role]);
  useEffect(() => { setSlow(false); if (!going) return; const t = setTimeout(() => setSlow(true), 180); return () => clearTimeout(t); }, [going]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFind((v) => !v); } if (e.key === 'Escape') { setFind(false); setMenu(false); setMe(false); } };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { if (!me) return; const off = (e: MouseEvent) => { if (meRef.current && !meRef.current.contains(e.target as Node)) setMe(false); }; document.addEventListener('mousedown', off); return () => document.removeEventListener('mousedown', off); }, [me]);

  const items = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const on = useMemo(() => { if (under(path, '/do')) return 'work'; let best: { key: string; len: number } | null = null; for (const i of items) for (const h of [i.href, i.also]) if (h && under(path, h) && (!best || h.length > best.len)) best = { key: i.key, len: h.length }; return best?.key ?? (under(path, '/people') || path === '/' ? '' : 'more'); }, [items, path]);
  if (wall) return <>{children}<IdleLock minutes={idle} /></>;
  const bar = items.slice(0, 1).concat(items.filter((i, n) => n > 0 && (i.stop || i.key === 'day' || i.key === 'checkin'))).slice(0, 4); const up = pulse?.mine.up ?? 0;
  const more: NavItem = { key: 'more', href: '/more', label: 'All screens', icon: 'more' };

  return (
    <div className="dense flex min-h-dvh bg-ground">
      <IdleLock minutes={idle} />
      <SendKept />
      <aside className="sticky top-0 hidden h-dvh w-[208px] shrink-0 flex-col border-r border-line bg-white lg:flex print:hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <Link href="/" className="flex h-[56px] shrink-0 items-center gap-2.5 border-b border-line px-4" aria-label="Health1 Connect"><img src="/health1-logo.webp" alt="Health1" className="h-8 w-auto" /><span className="border-l border-slate-300 pl-2.5 text-head font-semibold text-slate-700">Connect</span></Link>
        <nav className="min-h-0 flex-1 overflow-y-auto px-2 py-2" aria-label="Main"><Entries groups={groups} on={on} pulse={pulse} /><div className="mt-3 border-t border-line pt-2"><Entries groups={[{ key: 'more', label: null, items: [more] }]} on={on} pulse={null} /></div></nav>
        <div className="flex items-center gap-2.5 border-t border-line px-3 py-2.5"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand text-xs font-semibold text-white" aria-hidden>{user.initials}</span><span className="min-w-0"><span className="block truncate text-grid font-semibold" data-keep-words>{plain(user.name)}</span><span className="block truncate text-xs text-slate-500"><span>{user.role}</span>{user.at ? <>, <span>{user.at}</span></> : null}</span></span></div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-[56px] shrink-0 items-center gap-2 border-b border-line bg-white px-3 sm:gap-3 sm:px-4 print:hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <Link href="/" className="flex h-10 shrink-0 items-center lg:hidden" aria-label="Health1 Connect"><img src="/health1-logo.webp" alt="Health1" className="h-8 w-auto" /></Link>
          {picker ?? <span className="hidden h-9 items-center gap-2 rounded-md border border-line px-3 text-grid font-semibold sm:flex" data-keep-words><Building2 className="h-4 w-4 text-brand" aria-hidden />{place(hospital)}</span>}
          <button type="button" onClick={() => setFind(true)} className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-md border border-slate-300 bg-slate-50 px-3 text-left text-grid text-slate-600 hover:border-brand sm:h-9 sm:max-w-[30rem]"><Search className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">Find a patient, or ask a question</span><kbd className="ml-auto hidden shrink-0 whitespace-nowrap rounded border border-slate-300 bg-white px-1.5 font-sans text-tiny text-slate-500 md:block">Ctrl K</kbd></button>
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <span className="hidden items-center gap-1.5 text-xs text-slate-600 xl:flex" role="status"><span className={cx('h-2 w-2 rounded-full', live ? 'bg-emerald-600' : 'bg-amber-500')} aria-hidden /><span>{live ? 'Live' : 'No connection'}</span></span>
            {up > 0 ? <Link href="/work?view=up" className="relative grid h-10 w-10 place-items-center rounded-md text-slate-600 hover:bg-slate-100 sm:h-9 sm:w-9" aria-label="Sent up to you"><Bell className="h-[18px] w-[18px]" aria-hidden /><span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-tiny font-semibold text-white" data-keep-words>{up > 99 ? '99+' : up}</span></Link> : null}
            <div className="relative" ref={meRef}>
              <button type="button" onClick={() => setMe((v) => !v)} aria-expanded={me} aria-label={`${user.initials}, ${plain(user.name)}`} className="flex h-10 items-center gap-1 rounded-md px-1 hover:bg-slate-50 sm:h-9"><span className="grid h-8 w-8 place-items-center rounded-full bg-brand text-xs font-semibold text-white" aria-hidden>{user.initials}</span><ChevronDown className="hidden h-4 w-4 text-slate-500 sm:block" aria-hidden /></button>
              {me ? <div className="absolute right-0 top-full z-50 mt-1.5 w-[min(19rem,calc(100vw-1.5rem))] rounded-lg border border-line bg-white p-3.5 shadow-lg"><p className="text-head font-semibold" data-keep-words>{plain(user.name)}</p><p className="text-xs text-slate-600"><span>{user.role}</span>{user.at ? <>, <span>{user.at}</span></> : null}</p><div className="mt-3 space-y-3 border-t border-line pt-3">{account}</div></div> : null}
            </div>
          </div>
        </header>
        {pulse?.alerts?.length ? <Alerts rows={pulse.alerts} at={pulse.at} /> : null}
        <main aria-busy={slow} className={cx('flex-1 px-3 pb-24 pt-3 sm:px-4 sm:pt-4 lg:pb-6 print:p-0', !isWide(path) && 'mx-auto w-full max-w-6xl')}>{slow && going !== at ? <PageOutline /> : null}<div className={slow ? (going === at ? 'opacity-50 transition-opacity' : 'hidden') : undefined}>{children}</div></main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden" aria-label="Main">
        <ul className="mx-auto flex max-w-xl">{bar.map((i) => { const cur = i.key === on; const c = countOf(pulse, i); return <li key={i.key} className="min-w-0 flex-1"><Link href={i.href} aria-current={cur ? 'page' : undefined} className={cx('flex h-16 flex-col items-center justify-center gap-0.5 text-tiny', cur ? 'font-semibold text-teal-900' : 'text-slate-600')}><span className={cx('relative grid h-7 w-12 place-items-center rounded-full', cur && 'bg-teal-100')}><NavIcon name={i.icon} className="h-5 w-5" />{i.key === 'work' && pulse?.mine.here ? <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-emerald-700 px-1 text-center font-semibold leading-[18px] text-white"><span data-keep-words>{pulse.mine.here}</span><span className="sr-only">in the hospital now</span></span> : c && (i.stop ? isHot(c) : c.late > 0) ? <span className="absolute right-1.5 top-0.5 h-2 w-2 rounded-full bg-red-600" aria-hidden /> : null}</span><span className="max-w-full truncate">{i.short ?? i.label}</span></Link></li>; })}
          <li className="min-w-0 flex-1"><button type="button" onClick={() => setMenu(true)} className="flex h-16 w-full flex-col items-center justify-center gap-0.5 text-tiny text-slate-600"><span className="grid h-7 w-12 place-items-center"><LayoutGrid className="h-5 w-5" aria-hidden /></span><span>Menu</span></button></li></ul>
      </nav>
      {menu ? <div className="fixed inset-0 z-[55] overflow-y-auto bg-white p-3 lg:hidden" role="dialog" aria-label="Menu"><div className="mb-2 flex items-center justify-between"><p className="px-2 text-name font-semibold">Menu</p><button type="button" onClick={() => setMenu(false)} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-md text-slate-600"><X className="h-5 w-5" aria-hidden /></button></div><Entries groups={[...groups, { key: 'more', label: null, items: [more] }]} on={on} pulse={pulse} big /></div> : null}
      {find ? <FinderBox screens={finder} stops={groups.flatMap((g) => g.items).filter((i) => i.stop).map((i) => i.key)} canFind={canFind} onClose={() => setFind(false)} /> : null}
    </div>
  );
}

/** One box for everything: patients as they are typed, by name, mobile or Health1 ID, and screens by their name. */
function FinderBox({ screens, stops, canFind, onClose }: { screens: Finder[]; stops: string[]; canFind: boolean; onClose: () => void }) {
  const router = useRouter(); const [q, setQ] = useState(''); const [pick, setPick] = useState(0); const [found, setFound] = useState<Found[]>([]); const [lists, setLists] = useState<AskAnswer[]>([]); const [busy, setBusy] = useState(false); const [more, setMore] = useState(false); const [asking, setAsking] = useState(false); const [why, setWhy] = useState<string | null>(null); const now = useRef(''); const text = q.trim(); now.current = text;
  useEffect(() => {
    setWhy(null); setMore(false); setAsking(false); if (text.length < 3) { setFound([]); setLists([]); setBusy(false); return; } let on = true; setBusy(true); const get = (url: string): Promise<{ rows?: Found[] } & Partial<AskReply>> => fetch(url, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    const t = setTimeout(() => { void Promise.all([canFind ? get(`/api/patients?q=${encodeURIComponent(text)}`).then((d) => { if (on) setFound(d.rows ?? []); }) : null, /\d{5}/.test(text) ? null : get(`/api/ask?q=${encodeURIComponent(text)}`).then((d) => { if (on) { setLists(d.answers ?? []); setMore(Boolean(d.more)); } })]).finally(() => { if (on) setBusy(false); }); }, 220);
    return () => { on = false; clearTimeout(t); };
  }, [text, canFind]);
  const pages = useMemo(() => { const low = text.toLowerCase(); return screens.filter((x) => !low || x.label.toLowerCase().includes(low) || x.help.toLowerCase().includes(low)).slice(0, text ? 5 : 6); }, [screens, text]);
  const examples = useMemo(() => (text ? [] : EXAMPLES.filter((x) => !x.stop || stops.includes(x.stop)).slice(0, 4)), [text, stops]); const all = canFind && text.length > 1;
  // The language model is offered for a real question only: several words or another script, and nobody of that name.
  const free = more && !why && found.length === 0 && (text.split(' ').length > 2 || /[^\u0000-\u024F]/.test(text));
  const askAi = async () => { if (asking) return; setAsking(true); const mine = text; const r = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q: mine }) }).then((x) => x.json() as Promise<AskReply>).catch((): AskReply => ({ answers: [], why: 'No connection. Try again.' })); if (now.current !== mine) return; setAsking(false); setLists(r.answers); setMore(false); setWhy(r.answers.length ? null : r.why ?? 'The language model gave no answer.'); };
  const hits = useMemo<{ href: string; centre: string | null; ask?: true }[]>(() => [...lists.map((l) => ({ href: l.href, centre: l.centre })), ...(free ? [{ href: '', centre: null, ask: true as const }] : []), ...found.map((f) => ({ href: `/people/${f.person_id}`, centre: null })), ...(all ? [{ href: `/people?q=${encodeURIComponent(text)}`, centre: null }] : []), ...pages.map((x) => ({ href: x.href, centre: null }))], [lists, free, found, pages, all, text]);
  useEffect(() => { setPick(0); }, [q, found.length, lists.length]);
  const go = async (h: { href: string; centre?: string | null; ask?: true }) => { if (h.ask) { void askAi(); return; } onClose(); if (h.centre) await pickCentre(h.centre); router.push(h.href); if (h.centre) router.refresh(); }; const row = (i: number) => cx('flex w-full items-center gap-3 rounded-md px-3 py-2 text-left', i === pick ? 'bg-teal-50' : ''); const f0 = lists.length + (free ? 1 : 0); const a0 = f0 + found.length; const p0 = a0 + (all ? 1 : 0);
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-ink-950/40 p-3 pt-[8vh]" onClick={onClose}>
      <div role="dialog" aria-label="Find a patient or a screen, or ask" className="w-full max-w-xl overflow-hidden rounded-lg bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line pl-3.5 pr-1.5"><Search className={cx('h-4 w-4 shrink-0 text-slate-500', busy && 'animate-pulse')} aria-hidden />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, mobile, Health1 ID, or ask in plain words" aria-label="Name, mobile, Health1 ID, or ask in plain words" onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setPick((p) => Math.min(p + 1, hits.length - 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setPick((p) => Math.max(p - 1, 0)); } if (e.key === 'Enter' && hits[pick]) { e.preventDefault(); void go(hits[pick]); } }} className="h-12 min-w-0 flex-1 border-0 bg-transparent text-base shadow-none outline-none focus:!shadow-none" />
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" aria-hidden /></button></div>
        <ul className="max-h-[62vh] overflow-y-auto p-1.5">
          {examples.map((x) => <li key={x.q}><button type="button" onClick={() => setQ(x.q)} className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-head text-ai-800 hover:bg-ai-50"><BrainCircuit className="h-4 w-4 shrink-0" aria-hidden /><span>{x.q}</span></button></li>)}
          {lists.map((l, i) => <li key={l.href + l.centre}><button type="button" onClick={() => void go(l)} onMouseEnter={() => setPick(i)} className={cx(row(i), i === pick ? '!bg-ai-100' : 'bg-ai-50', 'mb-1 border border-ai-200')}><BrainCircuit className="h-4 w-4 shrink-0 text-ai-700" aria-hidden /><span className="min-w-0 flex-1"><span className="block text-head font-semibold"><span data-keep-words>{l.total.toLocaleString('en-IN')}</span> <span>{l.total === 1 ? 'patient' : 'patients'}</span>{l.late > 0 ? <span className="ml-1.5 text-xs font-medium text-red-700"><span data-keep-words>{l.late.toLocaleString('en-IN')}</span> <span>late</span></span> : null}{l.value ? <span className="ml-1.5 text-xs font-normal text-slate-600" data-keep-words>{formatRupeesShort(l.value)}</span> : null}</span>
            <span className="mt-0.5 flex flex-wrap gap-1">{l.words.map((w) => <span key={w} className="rounded bg-white px-1.5 text-xs text-ai-800 ring-1 ring-inset ring-ai-200">{w}</span>)}{l.facts.map((w) => <span key={w} className="rounded bg-white px-1.5 text-xs text-slate-800 ring-1 ring-inset ring-line" data-keep-words>{w}</span>)}</span></span><ChevronRight className="h-4 w-4 shrink-0 text-ai-700" aria-hidden /></button></li>)}
          {free ? <li><button type="button" disabled={asking} onClick={() => void askAi()} onMouseEnter={() => setPick(lists.length)} className={cx(row(lists.length), pick === lists.length ? '!bg-ai-100' : 'bg-ai-50', 'mb-1 border border-ai-200')}><BrainCircuit className={cx('h-4 w-4 shrink-0 text-ai-700', asking && 'animate-pulse')} aria-hidden /><span className="min-w-0 flex-1"><span className="block text-head font-semibold text-ai-800">{asking ? 'The AI is reading your question' : 'Ask the AI what you mean'}</span><span className="block text-xs text-slate-600">Names and mobile numbers are taken out before the question leaves our server.</span></span></button></li> : null}
          {why ? <li role="status" className="mb-1 rounded-md border border-line bg-slate-50 px-3 py-2 text-head text-slate-700">{why}</li> : null}
          {found.map((f, k) => { const i = f0 + k; return <li key={f.person_id}><button type="button" onClick={() => void go({ href: `/people/${f.person_id}` })} onMouseEnter={() => setPick(i)} className={row(i)}><UserRound className="h-4 w-4 shrink-0 text-slate-500" aria-hidden /><span className="min-w-0 flex-1" data-keep-words><span className="block truncate text-head"><b className="font-semibold">{f.name}</b> <span className="text-xs text-slate-500">{sexAge(f.age, f.sex)}</span>{f.died_on ? <span className="ml-1.5 text-xs font-medium text-slate-700" data-words>Has died</span> : null}</span><span className="block truncate text-xs text-slate-500">{[f.h1, f.city].filter(Boolean).join(', ')}</span></span>{f.ticket ? <span className="shrink-0 rounded bg-slate-100 px-1.5 text-xs" data-keep-words>{f.ticket}</span> : f.now?.state ? <span className="shrink-0 text-xs text-slate-600">{f.now.state}</span> : null}</button></li>; })}
          {all ? <li><button type="button" onClick={() => void go(hits[a0])} onMouseEnter={() => setPick(a0)} className={row(a0)}><Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden /><span className="text-head">All patients like <span className="font-semibold" data-keep-words>{text}</span></span></button></li> : null}
          {pages.map((s, k) => { const i = p0 + k; return <li key={s.href}><button type="button" onClick={() => void go({ href: s.href })} onMouseEnter={() => setPick(i)} className={row(i)}><LayoutGrid className="h-4 w-4 shrink-0 text-slate-500" aria-hidden /><span className="min-w-0 flex-1"><span className="block text-head font-medium">{s.label}</span>{s.help ? <span className="block truncate text-xs text-slate-500">{s.help}</span> : null}</span></button></li>; })}
          {hits.length === 0 ? <li className="p-3 text-head text-slate-600">Nothing with that name.</li> : null}
        </ul>
      </div>
    </div>
  );
}
