'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { BrainCircuit, Check, TriangleAlert, UserRound, X } from 'lucide-react';
import Link from '@/components/shared/Link';
import { AlsoOpen } from '@/components/hq/AlsoOpen';
import { FinderBox, fromTyped } from '@/components/hq/Finder';
import { HereBar } from '@/components/hq/Here';
import { RoomBack } from '@/components/hq/Room';
import { Field, field, Pills } from '@/components/hq/step-parts';
import { btn, Chip, cx, Face, Panel, PanelHead } from '@/components/hq/ui';
import { phoneText } from '@/lib/answers';
import type { Aside } from '@/lib/aside';
import { suggest, urgentWords, type FoundPatient } from '@/lib/caller';
import { clock, dayMonth, dayWord, limit } from '@/lib/due';
import { G_CATEGORY, G_CHANNEL, G_RELATION, G_SEVERITY, G_SEVERITY_HELP, G_STATUS, type GrievanceBefore, type GrievanceDesk as Desk } from '@/lib/grievance';
import { place, plain, sexAge } from '@/lib/line';
import { poll } from '@/lib/presence';
import { takeGrievance, type GrievanceTaken } from './actions';

type Who = { kind: 'known'; id: string; name: string } | { kind: 'other' } | null;
export const area = cx(field, '!h-auto resize-y py-2 leading-snug');

/** What the same patient said before. */
export function Before({ rows }: { rows: GrievanceBefore[] }) {
  return <ul className="divide-y divide-line">{rows.map((b) => <li key={b.id}><Link href={`/grievances/${b.id}`} className="block px-3 py-1.5 text-grid hover:bg-slate-50"><span className="flex justify-between gap-2"><b className="font-medium">{G_CATEGORY[b.category] ?? b.category}</b><span className="text-xs text-slate-600" data-keep-words>{dayMonth(b.at)}</span></span><span className="line-clamp-2 text-xs text-slate-600" data-keep-words>{b.detail}</span><span className="text-xs text-slate-600">{G_STATUS[b.status] ?? b.status}</span></Link></li>)}</ul>;
}

/** Record a grievance: who complains, what happened in their words, how serious, and who looks into it. Saved in one step, then the next one. */
export function GrievanceDesk({ first, start }: { first: Desk; start: { id: string; name: string } | null }) {
  const [centre, setCentre] = useState(first.centre); const [people, setPeople] = useState(first.people); const [typed, setTyped] = useState(''); const [who, setWho] = useState<Who>(start ? { kind: 'known', ...start } : null); const [beside, setBeside] = useState<Aside | null>(null); const [before, setBefore] = useState<GrievanceBefore[]>([]);
  const [relation, setRelation] = useState(start ? 'patient' : 'family'); const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [detail, setDetail] = useState(''); const [category, setCategory] = useState(''); const [severity, setSeverity] = useState('minor'); const [channel, setChannel] = useState('desk'); const [when, setWhen] = useState(''); const [other, setOther] = useState(false);
  const [stay, setStay] = useState(true); const [told, setTold] = useState(false); const [owner, setOwner] = useState(''); const [error, setError] = useState<string | null>(null); const [saved, setSaved] = useState<(GrievanceTaken & { name: string }) | null>(null); const [busy, save] = useTransition(); const [round, setRound] = useState(0);
  const top = useRef<HTMLDivElement>(null); const what = useRef<HTMLTextAreaElement>(null); const whoBox = useRef<HTMLDivElement>(null);

  const pid = who?.kind === 'known' ? who.id : null;
  // Only a proposal: what the words are about stands until the desk picks something, and a serious word only asks.
  const words = useMemo(() => Object.fromEntries(Object.entries(first.words ?? {}).filter(([, w]) => !w[0] || G_CATEGORY[w[0]])), [first.words]);
  const guess = useMemo(() => suggest(detail, words), [detail, words]); const grave = useMemo(() => urgentWords(detail, words), [detail, words]); const about = category || guess?.speciality || '';
  useEffect(() => {
    setBeside(null); setBefore([]); if (!pid) return; let live = true;
    void poll(`/api/board?what=aside&id=${pid}&centre=${centre}`).then(async (r) => { const x = await r.json(); if (!live) return; if (r.ok) setBeside(x as Aside); else setError(x.error); }).catch(() => { if (live) setError('No connection. Try again.'); });
    void poll(`/api/board?what=said&id=${pid}`).then(async (r) => { if (live && r.ok) setBefore((await r.json()) as GrievanceBefore[]); }).catch(() => undefined);
    return () => { live = false; };
  }, [pid, centre]);
  const otherHospital = (id: string) => { setCentre(id); setOwner(''); void poll(`/api/board?what=grievance-desk&centre=${id}`).then(async (r) => { if (r.ok) setPeople(((await r.json()) as Desk).people); }).catch(() => undefined); };

  const clear = useCallback(() => { setWho(null); setTyped(''); setName(''); setPhone(''); setRelation('family'); setDetail(''); setCategory(''); setSeverity('minor'); setWhen(''); setOther(false); setStay(true); setTold(false); setOwner(''); setError(null); setRound((n) => n + 1); }, []);
  const pick = (o: FoundPatient) => { setError(null); setWho({ kind: 'known', id: o.person_id, name: o.name }); setRelation('patient'); setTimeout(() => what.current?.focus(), 0); };
  const stranger = () => { const v = fromTyped(typed); setError(null); setName(v.name); setPhone(v.mobile); setRelation('family'); setWho({ kind: 'other' }); };
  const inBed = beside?.person.here?.place === 'bed'; const minutes = first.limits[severity as 'minor' | 'major' | 'critical'] ?? null; const from = when ? Date.parse(`${when}:00+05:30`) : Date.parse(first.at); const by = minutes ? new Date(from + minutes * 60_000).toISOString() : null; const shown = who?.kind === 'known' ? who.name : name.trim();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!who) { setError('Who complains? Find the patient, or write the name.'); whoBox.current?.scrollIntoView({ block: 'center' }); return; }
    if (who.kind === 'other' && name.trim().length < 2) { setError('Write the name of the person who complains.'); return; }
    if (detail.trim().length < 5) { setError('Write what happened, in their words.'); what.current?.focus(); return; }
    if (!about) { setError('Pick what it is about.'); return; }
    save(async () => {
      setError(null); const r = await takeGrievance({ centre, person: pid ?? undefined, name, phone, relation, detail, category: about, severity, channel, when: when || undefined, stay, told, owner: owner || undefined });
      if (!r.done) { setError(r.error ?? 'The grievance could not be saved.'); return; }
      setSaved({ ...r.done, name: shown }); clear(); window.dispatchEvent(new Event('h1:changed')); top.current?.scrollIntoView({ block: 'start' });
    });
  };

  return (
    <div ref={top} className="scroll-mt-20">
      <RoomBack href="/grievances" label="Grievance register" />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1 className="text-xl font-semibold tracking-tight">Record a grievance</h1><p className="text-grid text-slate-600">Listen first. Say sorry for the trouble. Write it in their words.</p>
        {first.hospitals.length > 1 ? <label className="ml-auto flex items-center gap-2 text-grid"><span className="text-slate-600">Hospital</span><select value={centre} onChange={(e) => otherHospital(e.target.value)} className={cx(field, '!w-40')} data-keep-words>{first.hospitals.map((c) => <option key={c.id} value={c.id}>{place(c.name)}</option>)}</select></label> : null}</div>
      {saved ? <div role="status" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-grid"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand text-white" aria-hidden><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
        <p className="min-w-0 flex-1"><b className="font-semibold">Saved</b>: <span data-keep-words>{saved.ref}, {saved.name}</span> {saved.status === 'open' ? <span className="block text-xs text-slate-700"><span>Tell them who looks into it, within</span> <span>{first.limits.ack ? limit(first.limits.ack) : null}</span></span> : saved.target_at ? <span className="block text-xs text-slate-700"><span>To be resolved by</span> <span data-keep-words>{dayMonth(saved.target_at)}, {clock(saved.target_at)}</span></span> : null}</p>
        <Link href={`/grievances/${saved.id}`} className={btn(saved.status === 'open' ? 'main' : 'plain')}>Open it</Link></div> : null}
      <form onSubmit={submit} className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-3">
          <div ref={whoBox} className="scroll-mt-20"><Panel>
            {who === null ? <><PanelHead title="Who complains?" /><FinderBox key={round} typed={typed} onType={(x) => { setTyped(x); setError(null); }} onPick={pick} onNew={stranger} add="Not a patient" autoFocus /></>
              : who.kind === 'known' ? (
                <><div className="flex items-start gap-3 p-3"><Face name={who.name} size="lg" /><div className="min-w-0 flex-1"><h2 className="text-name font-semibold leading-tight" data-keep-words>{who.name}</h2><p className="text-xs text-slate-600" data-keep-words>{beside ? [sexAge(beside.person.age, beside.person.sex), beside.person.h1, beside.person.phones.map(phoneText).join(', '), beside.person.city].filter(Boolean).join(', ') : ' '}</p>{beside?.person.card ? <p className="mt-1"><Chip tone="info"><span data-keep-words>{beside.person.card}</span></Chip></p> : null}</div>
                  <button type="button" onClick={() => { setWho(null); setError(null); }} className={btn('quiet')}><X className="h-4 w-4" aria-hidden /><span>Another patient</span></button></div>
                  {beside?.person.here ? <HereBar h={beside.person.here} talk={false} /> : null}</>
              ) : <PanelHead title="Not a patient of ours"><button type="button" onClick={() => { setWho(null); setError(null); }} className={btn('quiet')}><X className="h-4 w-4" aria-hidden /><span>Back to the search</span></button></PanelHead>}
            {who ? <div className={cx('grid gap-3 p-3 sm:grid-cols-2', who.kind === 'known' && 'border-t border-line')}>
              <div className="sm:col-span-2"><Pills label={who.kind === 'known' ? 'Who speaks for the patient?' : 'Who is it?'} options={who.kind === 'known' ? { patient: 'The patient', family: 'Family', visitor: 'Visitor', other: 'Other' } : { family: 'Family of a patient', visitor: 'Visitor', other: 'Other' }} value={relation} onPick={setRelation} /></div>
              {relation !== 'patient' || who.kind === 'other' ? <><Field label={who.kind === 'known' ? 'Their name' : 'Name'}><input value={name} onChange={(e) => { setName(e.target.value); setError(null); }} maxLength={120} autoComplete="off" autoFocus={who.kind === 'other' && !name} className={field} /></Field>
                <Field label="Their number, to call back"><input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="numeric" maxLength={20} autoComplete="off" className={field} /></Field></> : null}</div> : null}
          </Panel></div>
          <Panel><div className="space-y-3 p-3">
            <div><label htmlFor="grievance-what" className="mb-1 block text-head font-semibold">What happened?</label>
              <textarea id="grievance-what" ref={what} value={detail} onChange={(e) => { setDetail(e.target.value); setError(null); }} rows={3} maxLength={2000} placeholder="In their words: waited two hours for the final bill, nobody told us why" className={cx(area, 'min-h-[4.75rem]')} /></div>
            <div><Pills label="What is it about?" options={G_CATEGORY} value={about} onPick={(v) => { setCategory(v); setError(null); }} />
              {!category && guess ? <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-grid text-ai-800" role="status"><BrainCircuit className="h-4 w-4 shrink-0" aria-hidden /><b className="font-semibold">{G_CATEGORY[guess.speciality]}</b><span className="text-slate-700"><span>because of</span> <span data-keep-words>“{guess.word}”</span></span></p> : null}</div>
            <div role="radiogroup" aria-label="How serious is it?"><span className="mb-1 block text-xs font-medium text-slate-600">How serious is it?</span><div className="grid gap-1.5 sm:grid-cols-3">{Object.entries(G_SEVERITY).map(([k, l]) => { const m = first.limits[k as 'minor' | 'major' | 'critical']; const is = severity === k; return (
              <button key={k} type="button" role="radio" aria-checked={is} onClick={() => setSeverity(k)} className={cx('flex flex-col rounded-md border px-3 py-2 text-left text-grid', is ? (k === 'critical' ? 'border-red-600 bg-red-50 ring-1 ring-red-600' : 'border-brand bg-teal-50 ring-1 ring-brand') : 'border-slate-300 bg-white hover:border-brand')}><span className="font-semibold">{l}</span><span className="text-xs leading-snug text-slate-700">{G_SEVERITY_HELP[k]}</span>{m ? <span className="mt-1 text-xs font-medium text-slate-800"><span>Resolved within</span> <span>{limit(m)}</span></span> : null}</button>); })}</div>
              {grave.length > 0 && severity !== 'critical' ? <p role="status" className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-md bg-red-50 px-2.5 py-1.5 text-grid text-red-900"><TriangleAlert className="h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0 flex-1"><b className="font-semibold" data-keep-words>“{grave[0]}”</b> <span>can mean harm, a danger, or trouble with the law. Is it critical?</span></span><button type="button" onClick={() => setSeverity('critical')} className={btn()}>Yes, critical</button></p> : null}</div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="How did it reach us?"><select value={channel} onChange={(e) => setChannel(e.target.value)} className={field}>{Object.entries(G_CHANNEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <div><span className="mb-1 block text-xs font-medium text-slate-600">When was it said?</span>{other ? <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="When was it said?" className={field} /> : <div className="flex items-center gap-2"><span className="text-grid font-medium">Now</span><button type="button" onClick={() => setOther(true)} className={btn('quiet')}>Earlier</button></div>}</div></div>
            {inBed ? <label className="flex min-h-9 items-center gap-2 text-grid"><input type="checkbox" checked={stay} onChange={(e) => setStay(e.target.checked)} className="h-4 w-4 accent-teal-700" /><span>It is about this stay</span><span className="text-slate-600" data-keep-words>{beside?.person.here?.spot}</span></label> : null}
          </div></Panel>
          <div className="save-bar sticky bottom-0 z-20 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white p-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] max-lg:bottom-[calc(56px+env(safe-area-inset-bottom))]">
            {error ? <p role="alert" className="w-full rounded-md bg-red-50 px-2.5 py-2 text-grid font-medium text-red-800">{error}</p> : null}
            <div className="min-w-0 flex-1 text-grid" aria-live="polite"><p className="truncate font-semibold">{shown ? <span data-keep-words>{shown}</span> : <span className="text-amber-800">Who complains?</span>}</p>
              <p className="truncate text-slate-700"><span>{about ? G_CATEGORY[about] : 'Pick what it is about'}</span>, <span>{G_SEVERITY[severity]}</span>{by ? <>, <span>resolve by</span> <span data-keep-words>{dayMonth(by)}, {clock(by)}</span></> : null}</p></div>
            <button type="submit" disabled={busy} className={cx(btn('main', 'md'), 'px-5 max-lg:h-11')}>{busy ? 'Saving' : told ? 'Save, they know who has it' : 'Save the grievance'}</button></div>
        </div>
        <div className="min-w-0 space-y-3">
          <Panel><PanelHead title="Who looks into it?" /><div className="space-y-2.5 p-3 text-grid">
            <Field label="Give it to"><select value={owner} onChange={(e) => setOwner(e.target.value)} className={field} data-keep-words><option value="" data-words>Me</option>{people.filter((x) => x.id !== first.me).map((x) => <option key={x.id} value={x.id}>{plain(x.name)}, {x.roles}</option>)}</select></Field>
            <label className="flex items-start gap-2 rounded-md border border-line p-2.5"><input type="checkbox" checked={told} onChange={(e) => setTold(e.target.checked)} className="mt-0.5 h-4 w-4 accent-teal-700" /><span><span className="font-medium">I have told them who looks into it, and by when</span>{by ? <span className="block text-xs text-slate-600"><span>By</span> <span data-keep-words>{dayWord(by)}, {clock(by)}</span></span> : null}</span></label>
            {told ? null : <p className="text-xs text-slate-600"><span>Otherwise the patient coordinator tells them, within</span> <span className="whitespace-nowrap">{first.limits.ack ? limit(first.limits.ack) : null}</span></p>}</div></Panel>
          {before.length > 0 ? <Panel><PanelHead title="Said before" note={<span data-keep-words>{before.length}</span>} /><Before rows={before} /></Panel> : null}
          {pid && beside ? <Panel><PanelHead title="Open for this patient" /><div className="px-2 pb-2">{beside.open.length > 0 ? <AlsoOpen rows={beside.open} person={pid} /> : <p className="px-1 py-3 text-grid text-slate-600">Nothing is open for this patient.</p>}</div></Panel> : who?.kind === 'other' ? <Panel className="flex items-start gap-2.5 p-3 text-grid text-slate-700"><UserRound className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden /><p>When they speak about a patient of ours, look for the patient instead and pick Family. Then the ward and the doctor see it as well.</p></Panel> : null}
        </div>
      </form>
    </div>
  );
}
