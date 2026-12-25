'use client';

import { Bell, BrainCircuit, Building2, ChevronDown, Search } from 'lucide-react';
import Link from '@/components/shared/Link';
import { ICONS } from '@/components/staff/icons';
import { cx } from './ui';

export type NavItem = { key: string; href: string; label: string; icon?: string; n?: number; late?: number; /** A stop on the patient's line. */ stop?: boolean };
export type NavGroup = { label: string | null; items: NavItem[] };

const NavIcon = ({ name, className }: { name: string; className: string }) => { const I = ICONS[name] ?? ICONS.work; return <I className={className} aria-hidden />; };

/** One stop of the menu's line: the dot stands on it, red when something there is late. */
function StopDot({ on, late, first, last }: { on: boolean; late: boolean; first: boolean; last: boolean }) {
  return (
    <span className="relative flex w-4 shrink-0 items-center justify-center self-stretch" aria-hidden>
      <span className={cx('absolute left-1/2 w-0.5 -translate-x-1/2 bg-teal-600/70', first ? 'top-1/2' : 'top-0', last ? 'bottom-1/2' : 'bottom-0')} />
      <span className={cx('relative rounded-full border-2', on ? 'h-3.5 w-3.5 border-brand bg-brand' : late ? 'h-2.5 w-2.5 border-red-600 bg-red-600' : 'h-2.5 w-2.5 border-brand bg-white')} />
    </span>
  );
}

export function HqFrame({ groups, on, hospital, user, alerts, prepared, children }: { groups: NavGroup[]; on: string; hospital: string; user: { name: string; role: string; initials: string }; alerts: number; prepared: number; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-ground">
      <aside className="sticky top-0 hidden h-screen w-[208px] shrink-0 flex-col border-r border-line bg-white lg:flex">
        <Link href="/" className="flex h-14 items-center gap-2.5 border-b border-line px-4"><img src="/health1-logo.webp" alt="Health1" className="h-8 w-auto" /><span className="border-l border-slate-300 pl-2.5 text-sm font-semibold text-slate-700">Connect</span></Link>
        <nav className="min-h-0 flex-1 overflow-y-auto px-2 py-2" aria-label="Main">
          {groups.map((g, gi) => {
            const stops = g.items.filter((i) => i.stop);
            return (
              <div key={gi} className={gi > 0 ? 'mt-3' : ''}>
                {g.label ? <p className="px-2 pb-1 text-xs font-medium text-slate-500">{g.label}</p> : null}
                <ul>{g.items.map((i) => {
                  const cur = i.key === on; const si = stops.indexOf(i);
                  return (
                    <li key={i.key}><Link href={i.href} aria-current={cur ? 'page' : undefined} className={cx('flex h-8 items-center gap-2 rounded-md px-2 text-grid', cur ? 'bg-teal-50 font-semibold text-teal-900' : 'text-slate-700 hover:bg-slate-50')}>
                      {i.stop ? <StopDot on={cur} late={Boolean(i.late)} first={si === 0} last={si === stops.length - 1} /> : <NavIcon name={i.icon ?? 'work'} className={cx('h-4 w-4 shrink-0', cur ? 'text-brand' : 'text-slate-500')} />}
                      <span className="min-w-0 flex-1 truncate">{i.label}</span>
                      {i.n !== undefined ? <span className={cx('text-xs tabular-nums', i.late && !i.stop ? 'font-semibold text-red-700' : 'text-slate-500')}>{i.n.toLocaleString('en-IN')}</span> : null}
                    </Link></li>);
                })}</ul>
              </div>);
          })}
        </nav>
        <div className="flex items-center gap-2.5 border-t border-line px-3 py-2.5"><span className="grid h-8 w-8 place-items-center rounded-full bg-brand text-xs font-semibold text-white">{user.initials}</span><span className="min-w-0"><span className="block truncate text-grid font-semibold">{user.name}</span><span className="block truncate text-xs text-slate-500">{user.role}</span></span></div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-white px-4">
          <button type="button" className="flex h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-grid font-semibold hover:border-brand"><Building2 className="h-4 w-4 text-brand" aria-hidden />{hospital}<ChevronDown className="h-4 w-4 text-slate-500" aria-hidden /></button>
          <button type="button" className="flex h-9 min-w-0 max-w-[30rem] flex-1 items-center gap-2 rounded-md border border-slate-300 bg-slate-50 px-3 text-left text-grid text-slate-500 hover:border-brand"><Search className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">Find a patient by name, mobile or Health1 ID, or ask a question</span><kbd className="ml-auto shrink-0 whitespace-nowrap rounded border border-slate-300 bg-white px-1.5 text-tiny text-slate-500">Ctrl K</kbd></button>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden items-center gap-1.5 text-xs text-slate-600 xl:flex"><span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden />Live</span>
            <button type="button" className="relative grid h-9 w-9 place-items-center rounded-md text-slate-600 hover:bg-slate-100" aria-label={`${alerts} alerts`}><Bell className="h-[18px] w-[18px]" aria-hidden /><span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-tiny font-semibold text-white">{alerts}</span></button>
            <button type="button" className="flex h-9 items-center gap-1.5 rounded-md bg-ai-700 px-3 text-grid font-semibold text-white hover:bg-ai-800"><BrainCircuit className="h-4 w-4" aria-hidden />AI desk<span className="rounded bg-white/20 px-1.5 text-xs">{prepared}</span></button>
          </div>
        </header>
        <main className="p-4">{children}</main>
      </div>
    </div>
  );
}
