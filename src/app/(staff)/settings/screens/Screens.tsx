'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BedDouble, CalendarDays, Check, MonitorPlay, Radar, Ticket, Users, type LucideIcon } from 'lucide-react';
import { Act, Field, field, Go, Sure } from '@/components/hq/step-parts';
import { btn, Chip, cx, Panel, PanelHead, TWO } from '@/components/hq/ui';
import { deviceWords } from '@/lib/device';
import { clock, dayMonth, span } from '@/lib/due';
import { place, plain } from '@/lib/line';
import { WALL_KINDS, WALL_LANGS, type ScreenRow, type ScreensData, type WallKind, type WallLang } from '@/lib/wall';
import { saveScreen, stopScreen } from './actions';

const ICON: Record<WallKind, LucideIcon> = { opd: Ticket, beds: BedDouble, stays: Users, command: Radar, event: CalendarDays };
const see = (s: ScreenRow) => (s.kind === 'event' ? `/events/${s.programme_id}/wall` : `${{ opd: '/opd', beds: '/beds', stays: '/inpatients', command: '/road' }[s.kind]}/wall${s.centre_id ? `?centre=${s.centre_id}` : ''}`);
const title = (k: WallKind) => WALL_KINDS.find((x) => x.key === k)?.title ?? k;

export function Screens({ d, host }: { d: ScreensData; host: string }) {
  const [edit, setEdit] = useState<string | null>(null); const router = useRouter(); const [done, setDone] = useState<string | null>(null); const now = Date.parse(d.at);
  // A TV says every minute that it is on: the list looks again now and then, and sooner while a new one has not been seen yet.
  const fresh = d.screens.some((s) => !s.seen_at); useEffect(() => { const t = setInterval(() => { if (document.visibilityState === 'visible' && !edit) router.refresh(); }, fresh ? 5_000 : 60_000); return () => clearInterval(t); }, [router, edit, fresh]);
  const had = useRef(d.screens.length); useEffect(() => { if (d.screens.length > had.current) setDone('Connected. The TV shows its picture within a few seconds.'); had.current = d.screens.length; }, [d.screens.length]);
  return (
    <div className={TWO}>
      <div className="min-w-0 space-y-3">
        {done ? <p role="status" className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-grid"><Check className="h-4 w-4 text-brand" aria-hidden /><span>{done}</span></p> : null}
        <Panel>
          <PanelHead title="Connected screens" note={<span data-keep-words>{d.screens.length}</span>} />
          {d.screens.length === 0 ? <div className="px-4 py-10 text-center"><MonitorPlay className="mx-auto h-8 w-8 text-slate-400" aria-hidden /><p className="mt-2 text-head font-semibold">No screen is connected yet</p><p className="mt-1 text-grid text-slate-600">Any TV with a web browser works, also a TV stick or an old tablet.</p></div>
            : <ul className="divide-y divide-line">{d.screens.map((s) => (edit === s.id
              ? <li key={s.id} className="p-3"><ScreenForm d={d} s={s} onDone={() => { setEdit(null); setDone('Saved. The screen changes within a few seconds.'); }} onClose={() => setEdit(null)} /></li>
              : <Row key={s.id} s={s} now={now} many={d.hospitals.length > 1} onEdit={() => { setDone(null); setEdit(s.id); }} />))}</ul>}
        </Panel>
      </div>
      <aside className={cx(d.screens.length === 0 && 'max-lg:order-first')}><Panel>
        <PanelHead title="Connect a screen" />
        <div className="space-y-3 p-3">
          <ol className="space-y-1.5 text-grid"><li><b className="font-semibold">1.</b> <span>Open this address in the browser of the TV:</span> <b className="block pl-4 text-head font-semibold" data-keep-words>{host}/w</b></li><li><b className="font-semibold">2.</b> <span>The TV shows a number. Type it here.</span></li></ol>
          <ScreenForm key={d.screens.length} d={d} onDone={() => undefined} />
        </div>
      </Panel></aside>
    </div>
  );
}

function Row({ s, now, many, onEdit }: { s: ScreenRow; now: number; many: boolean; onEdit: () => void }) {
  const Icon = ICON[s.kind]; const gone = s.seen_at ? now - Date.parse(s.seen_at) : null; const on = gone !== null && gone < 3 * 60_000;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-slate-100 text-slate-700" aria-hidden><Icon className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1"><b className="block truncate text-head font-semibold" data-keep-words>{s.name}</b><span className="block text-xs text-slate-600"><span>{title(s.kind)}</span>{many ? <>, <span data-keep-words={s.centre_id ? '' : undefined}>{place(s.centre)}</span></> : null}{s.only ? <span data-keep-words>, {s.only.split(', ').map(plain).join(', ')}</span> : null}{s.kind === 'opd' ? <span data-keep-words>, {s.languages.map((l) => WALL_LANGS[l]).join(' + ')}</span> : null}</span>
        <span className="block text-xs text-slate-500">{s.seen_from ? <span>{deviceWords(s.seen_from)}</span> : null}{s.by ? <><span>{s.seen_from ? ', ' : ''}connected by</span> <span data-keep-words>{plain(s.by)}, {dayMonth(s.connected_at)}</span></> : null}</span></span>
      {on ? <Chip tone="good">On</Chip> : gone === null ? <Chip>Not seen yet</Chip> : <Chip tone="bad"><span>Off for</span> <span data-keep-words>{span(gone)}</span></Chip>}
      <span className="flex flex-wrap gap-1.5"><a href={see(s)} target="_blank" rel="noreferrer" className={cx(btn('quiet'), 'max-lg:h-11')}>See it</a><button type="button" onClick={onEdit} className={cx(btn(), 'max-lg:h-11')}>Change</button>
        <Sure action={stopScreen} fields={{ id: s.id }} ask="The TV stops showing this at once. To use it again it is connected with a new number." yes="Disconnect it" className={cx(btn(), 'max-lg:h-11')}>Disconnect</Sure></span></li>
  );
}

/** For a new screen, with the number it shows, or for one that is connected. */
function ScreenForm({ d, s, onDone, onClose }: { d: ScreensData; s?: ScreenRow; onDone: () => void; onClose?: () => void }) {
  const [centre, setCentre] = useState(s?.centre_id ?? (s ? 'all' : d.hospitals.length === 1 ? d.hospitals[0].id : '')); const [kind, setKind] = useState<WallKind | ''>(s?.kind ?? ''); const [first, setFirst] = useState<WallLang>(s?.languages[0] ?? 'gu'); const [second, setSecond] = useState<WallLang | ''>(s ? s.languages[1] ?? '' : 'en'); const code = useRef<HTMLInputElement>(null);
  useEffect(() => { if (s) return; if (window.matchMedia('(min-width: 1024px)').matches) code.current?.focus(); }, [s]);
  const doctors = d.doctors.filter((x) => x.centre_id === centre); const wards = d.wards.filter((x) => x.centre_id === centre); const only = kind === 'opd' ? doctors : kind === 'beds' || kind === 'stays' ? wards : []; const events = d.events.filter((x) => x.centre_id === centre); const picked = kind === 'opd' ? s?.doctor_ids ?? [] : s?.ward_ids ?? [];
  return (
    <Act action={saveScreen} fields={s ? { id: s.id } : {}} onDone={onDone} className="space-y-3">
      {s ? null : <Field label="Number on the TV"><input ref={code} name="code" inputMode="numeric" autoComplete="off" maxLength={9} placeholder="123 456" required className={cx(field, '!h-12 text-center !text-xl font-semibold tracking-[0.2em] tabular-nums')} /></Field>}
      {d.hospitals.length > 1 ? <Field label="Hospital"><select name="centre" value={centre} onChange={(e) => { setCentre(e.target.value); if (e.target.value === 'all') setKind('command'); }} className={field}><option value="">Pick the hospital</option>{d.all ? <option value="all">All hospitals together (command centre)</option> : null}{d.hospitals.map((h) => <option key={h.id} value={h.id}>{place(h.name)}</option>)}</select></Field> : <input type="hidden" hidden name="centre" value={centre} />}
      <fieldset><legend className="mb-1 text-xs font-medium text-slate-600">What does it show?</legend><div className="grid gap-1.5">{WALL_KINDS.filter((k) => (centre === 'all' ? k.key === 'command' : k.key !== 'event' || events.length > 0)).map((k) => { const Icon = ICON[k.key]; return (
        <label key={k.key} className={cx('flex cursor-pointer items-start gap-2.5 rounded-md border px-2.5 py-2', kind === k.key ? 'border-brand bg-teal-50 ring-1 ring-brand' : 'border-line hover:border-brand')}><input type="radio" name="kind" value={k.key} checked={kind === k.key} onChange={() => setKind(k.key)} className="mt-0.5 h-4 w-4" /><span className="min-w-0"><span className="flex items-center gap-1.5 text-grid font-semibold"><Icon className="h-4 w-4 text-slate-600" aria-hidden /><span>{k.title}</span></span><span className="block text-xs text-slate-600">{k.text}</span></span></label>); })}</div></fieldset>
      <Field label="Name of the screen"><input name="name" defaultValue={s?.name ?? ''} maxLength={80} required autoComplete="off" placeholder="Waiting room, first floor" className={field} /></Field>
      {kind === 'event' ? <Field label="Event"><select name="event" defaultValue={s?.programme_id ?? (events.length === 1 ? events[0].id : '')} className={field}><option value="">Pick the event</option>{events.map((x) => <option key={x.id} value={x.id}>{plain(x.name)}</option>)}</select></Field> : null}
      {kind === 'opd' || kind === 'beds' || kind === 'stays' ? <div className="grid grid-cols-2 gap-2"><Field label={kind === 'opd' ? 'First language' : 'Language'}><select name="first" value={first} onChange={(e) => { const v = e.target.value as WallLang; setFirst(v); if (second === v) setSecond(''); }} className={field} data-keep-words>{Object.entries(WALL_LANGS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        {kind === 'opd' ? <Field label="Second language"><select name="second" value={second} onChange={(e) => setSecond(e.target.value as WallLang | '')} className={field} data-keep-words><option value="">–</option>{Object.entries(WALL_LANGS).filter(([k]) => k !== first).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field> : null}</div> : null}
      {kind && only.length > 1 ? <details open={picked.length > 0}><summary className="flex min-h-9 cursor-pointer items-center text-grid font-medium text-teal-800">{kind === 'opd' ? 'Only some doctors' : 'Only some wards'}</summary>
        <fieldset className="mt-1 max-h-56 overflow-y-auto rounded-md border border-line p-2" tabIndex={0}><legend className="sr-only">{kind === 'opd' ? 'Only these doctors' : 'Only these wards'}</legend><p className="pb-1 text-xs text-slate-600">Nothing ticked means all of them.</p>{only.map((o) => <label key={o.id} className="flex min-h-9 items-center gap-2 text-grid lg:min-h-7"><input type="checkbox" name={kind === 'opd' ? 'doctor' : 'ward'} value={o.id} defaultChecked={picked.includes(o.id)} className="h-4 w-4" /><span data-keep-words>{plain(o.name)}</span></label>)}</fieldset></details> : null}
      <div className="flex gap-2"><Go wide={!s}>{s ? 'Save' : 'Connect the screen'}</Go>{onClose ? <button type="button" onClick={onClose} className={cx(btn('quiet', 'md'), 'max-lg:h-11')}>Go back</button> : null}</div>
      {s ? <p className="text-xs text-slate-500"><span>Last seen</span> <span data-keep-words>{s.seen_at ? `${dayMonth(s.seen_at)}, ${clock(s.seen_at)}` : '–'}</span></p> : null}
    </Act>
  );
}
