'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { CheckCircle2 } from 'lucide-react';
import { cx } from '@/components/hq/ui';
import { nameIn, type Lang } from '@/lib/pages';
import { sendEnquiry, type EnquiryState } from './actions';

type Words = Record<string, string>; export type PublicCentre = { id: string; name: string; city: string | null; gu?: string | null; hi?: string | null };
const control = 'h-12 w-full rounded-lg border border-slate-400 bg-white px-3 text-base';
const chip = (on: boolean) => cx('inline-flex h-11 items-center rounded-lg border px-3.5 text-base', on ? 'border-brand bg-brand font-semibold text-white' : 'border-slate-400 bg-white hover:border-brand');
const dayIn = (k: number) => new Date(Date.now() + 19_800_000 + k * 86_400_000).toISOString().slice(0, 10); const hourHere = () => new Date(Date.now() + 19_800_000).getUTCHours();
const Label = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-base font-medium">{children}</span>;

function Send({ label, busy }: { label: string; busy: string }) { const { pending } = useFormStatus(); return <button type="submit" disabled={pending} className="h-14 w-full rounded-lg bg-brand px-4 text-lg font-semibold text-white hover:bg-teal-800 disabled:opacity-60">{pending ? busy : label}</button>; }
function Chips({ name, label, options, value, onPick }: { name: string; label: string; options: [string, string][]; value: string; onPick: (v: string) => void }) {
  return <fieldset><legend className="mb-1 text-base font-medium">{label}</legend><input type="hidden" hidden name={name} value={value} /><div className="flex flex-wrap gap-2">{options.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onPick(k)} className={chip(value === k)}>{l}</button>)}</div></fieldset>;
}

/** A patient asks Health1 to call: who, which hospital, and when they would like to come. The call centre sees the wish and books that day. */
export function EnquiryForm({ code, w, lang, centres, page }: { code: string; w: Words; lang: Lang; centres: PublicCentre[] | null; page?: string }) {
  const [state, action] = useFormState<EnquiryState, FormData>(sendEnquiry, {}); const v = state.values ?? {}; const box = useRef<HTMLDivElement>(null);
  const [when, setWhen] = useState('any'); const [other, setOther] = useState(''); const [part, setPart] = useState(''); const [late, setLate] = useState(true); useEffect(() => setLate(hourHere() >= 16), []);
  const day = when === 'today' ? dayIn(0) : when === 'tomorrow' ? dayIn(1) : when === 'other' ? other : '';
  useEffect(() => { if (state.done) box.current?.focus(); }, [state.done]);
  if (state.done) {
    const said = [nameIn(centres?.find((c) => c.id === state.asked?.centre), lang), state.asked?.day ? new Intl.DateTimeFormat(`${lang}-IN`, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(new Date(`${state.asked.day}T12:00:00+05:30`)) : null, state.asked?.part ? w[state.asked.part] : null].filter(Boolean).join(', ');
    return <div ref={box} tabIndex={-1} role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-emerald-950 outline-none"><p className="flex items-start gap-2 text-lg font-semibold"><CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" aria-hidden /><span>{w.thanks}</span></p>{said ? <p className="mt-2 text-base">{w.asked}: <b className="font-semibold">{said}</b>. {w.fix}</p> : null}</div>;
  }
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="code" value={code} /><input type="hidden" hidden name="lang" value={lang} />{page ? <input type="hidden" hidden name="page" value={page} /> : null}<input type="hidden" hidden name="day" value={day} />
      <div aria-hidden hidden><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <label className="block"><Label>{w.name}</Label><input name="full_name" required minLength={2} maxLength={120} defaultValue={v.full_name ?? ''} autoComplete="name" className={control} /></label>
      <label className="block"><Label>{w.mobile}</Label><input name="mobile" required inputMode="tel" defaultValue={v.mobile ?? ''} autoComplete="tel" className={control} /></label>
      {centres ? <label className="block"><Label>{w.hospital}</Label><select name="centre" required defaultValue={v.centre ?? ''} className={control}><option value="" disabled>{w.choose}</option>{centres.map((c) => <option key={c.id} value={c.id}>{nameIn(c, lang)}{lang === 'en' && c.city && c.city !== c.name ? `, ${c.city}` : ''}</option>)}</select></label> : null}
      <Chips name="when" label={w.when} value={when} onPick={setWhen} options={[['any', w.any], ...(late ? [] : [['today', w.today] as [string, string]]), ['tomorrow', w.tomorrow], ['other', w.other]]} />
      {when === 'other' ? <input type="date" aria-label={w.other} required min={dayIn(1)} max={dayIn(60)} value={other} onChange={(e) => setOther(e.target.value)} className={control} /> : null}
      {when !== 'any' ? <Chips name="part" label={w.part} value={part} onPick={(k) => setPart(part === k ? '' : k)} options={[['morning', w.morning], ['afternoon', w.afternoon], ['evening', w.evening]]} /> : null}
      <label className="block"><Label>{w.help}</Label><textarea name="concern" maxLength={500} rows={2} defaultValue={v.concern ?? ''} className={cx(control, '!h-auto py-2.5')} /></label>
      <label className="flex items-start gap-3 text-base"><input type="checkbox" name="consent" required className="mt-0.5 h-6 w-6 shrink-0 accent-teal-700" /><span>{w.consent}</span></label>
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-base text-red-800">{state.error}</p> : null}
      <Send label={w.send} busy={w.sending} />
    </form>
  );
}
