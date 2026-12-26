'use client';

import { useState } from 'react';
import { AlertTriangle, BrainCircuit, Check, Copy, Pencil, Plus, X } from 'lucide-react';
import { saveCampaignText, type MarketingState } from '@/app/(staff)/marketing/actions';
import { useModelOn } from '@/components/shared/Rights';
import { AD_LANGUAGES, adCheck, letters, PLACES, type AdLanguage, type AdPlace, type AdWord } from '@/lib/ad-words';
import { dayMonth } from '@/lib/due';
import { Act, Field, field, Go, Sure } from './step-parts';
import { btn, Chip, cx, Panel, PanelHead } from './ui';

export type AdText = { id: string; place: AdPlace; language: AdLanguage; body: string; ready_at: string | null; ready_name: string | null };
const small = 'grid h-11 w-11 shrink-0 place-items-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:h-7 lg:w-7';

/** What stands in the way of a text, or needs a second look: the word and the reason. */
export function AdWords({ found }: { found: AdWord[] }) {
  if (found.length === 0) return null;
  return <ul className="mt-1.5 space-y-1">{found.map((w) => <li key={w.word} className={cx('flex items-start gap-1.5 text-xs', w.stop ? 'text-red-800' : 'text-amber-900')}>{w.stop ? <X className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden /> : <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />}<span><b className="font-semibold">“{w.word}”</b> {w.why}</span></li>)}</ul>;
}
function Room({ place, body }: { place: AdPlace; body: string }) {
  const n = letters(body); const { max, hard } = PLACES[place]; const over = n > max;
  return <span className={cx('text-xs tabular-nums', over ? (hard ? 'font-semibold text-red-700' : 'font-semibold text-amber-800') : 'text-slate-600')}>{n} of {max} letters{over ? (hard ? ', too long' : ', the end is hidden') : ''}</span>;
}

/** The texts of a campaign: written and checked here, and copied to the advertisement once somebody has said they are ready. */
export function CampaignTexts({ campaign, rows, words, may }: { campaign: string; rows: AdText[]; words: AdWord[]; may: boolean }) {
  const [open, setOpen] = useState<AdText | 'new' | null>(null); const [copied, setCopied] = useState<string | null>(null);
  const copy = async (t: AdText) => { try { await navigator.clipboard.writeText(t.body); setCopied(t.id); setTimeout(() => setCopied(null), 2000); } catch { setCopied(null); } };
  const ready = rows.filter((r) => r.ready_at).length;
  return (
    <Panel className="mt-3 overflow-hidden">
      <PanelHead title="Texts of the advertisements" note={rows.length ? `${ready} of ${rows.length} ready to use` : undefined}>{may && open === null ? <button type="button" onClick={() => setOpen('new')} className={cx(btn(), 'max-lg:h-11')}><Plus className="h-3.5 w-3.5" aria-hidden /><span>Write a text</span></button> : null}</PanelHead>
      {open ? <Editor key={open === 'new' ? 'new' : open.id} campaign={campaign} t={open === 'new' ? null : open} words={words} close={() => setOpen(null)} /> : null}
      {rows.length === 0 && !open ? <p className="p-3 text-grid text-slate-600">{may ? 'Nothing yet. Write the texts here: each one is checked for promises and other words an advertisement of a hospital may not use.' : 'Nothing yet.'}</p> : null}
      {rows.length ? <ul className="divide-y divide-line">{rows.filter((r) => open === null || open === 'new' || open.id !== r.id).map((t) => (
        <li key={t.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2 md:flex-nowrap">
          <span className="w-full shrink-0 text-xs text-slate-600 md:w-40"><span className="block font-medium text-slate-800">{PLACES[t.place].short}</span><span>{AD_LANGUAGES[t.language]}</span>, <Room place={t.place} body={t.body} /></span>
          <span className="min-w-0 flex-1 basis-56"><span className="block whitespace-pre-line break-words text-grid" lang={t.language} data-keep-words>{t.body}</span><AdWords found={adCheck(t.body, words)} /></span>
          <span className="ml-auto flex shrink-0 items-center gap-1">
            <Chip tone={t.ready_at ? 'good' : undefined}>{t.ready_at ? `Ready, ${dayMonth(t.ready_at)}` : 'Draft'}</Chip>
            {t.ready_at ? <button type="button" onClick={() => void copy(t)} aria-label="Copy the text" title={t.ready_name ? `Copy. Said ready by ${t.ready_name}` : 'Copy'} className={small}>{copied === t.id ? <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}</button> : null}
            {may ? <button type="button" onClick={() => setOpen(t)} aria-label="Change the text" title="Change" className={small}><Pencil className="h-3.5 w-3.5" aria-hidden /></button> : null}
            {may ? <Sure action={saveCampaignText} fields={{ id: t.id, campaign, place: t.place, language: t.language, body: '', what: 'remove' }} ask="This text leaves the campaign." yes="Take it out" label="Take the text out" className={small}><X className="h-3.5 w-3.5" aria-hidden /></Sure> : null}
          </span>
        </li>))}</ul> : null}
      <span className="sr-only" role="status">{copied ? 'Copied' : ''}</span>
    </Panel>
  );
}

function Editor({ campaign, t, words, close }: { campaign: string; t: AdText | null; words: AdWord[]; close: () => void }) {
  const [where, setWhere] = useState<AdPlace>(t?.place ?? 'meta_text'); const [language, setLanguage] = useState<AdLanguage>(t?.language ?? 'gu'); const [body, setBody] = useState(t?.body ?? '');
  const [say, setSay] = useState(''); const [busy, setBusy] = useState(false); const [three, setThree] = useState<string[]>([]); const [taken, setTaken] = useState<string | null>(null); const [error, setError] = useState<string | null>(null); const model = useModelOn();
  const found = adCheck(body, words); const stop = found.some((w) => w.stop) || (PLACES[where].hard && letters(body) > PLACES[where].max);
  const ask = async () => {
    setBusy(true); setError(null);
    try {
      const r = await fetch('/api/ai/advert', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ campaign, place: where, language, say }) }); const j = (await r.json()) as { texts?: string[]; error?: string };
      if (j.texts?.length) setThree(j.texts); else setError(j.error ?? 'The language model gave no answer.');
    } catch { setError('No connection. Try again.'); } finally { setBusy(false); }
  };
  return (
    <div className="border-b border-line bg-slate-50/60 p-3">
      <Act<MarketingState> action={saveCampaignText} fields={{ id: t?.id ?? '', campaign, place: where, language, by_model: taken !== null && taken === body ? '1' : '' }} onDone={close}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Field label="Where it is shown"><select value={where} disabled={t !== null} onChange={(e) => { setWhere(e.target.value as AdPlace); setThree([]); }} className={field}>{Object.entries(PLACES).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}</select></Field>
          <Field label="Language"><select value={language} disabled={t !== null} onChange={(e) => { setLanguage(e.target.value as AdLanguage); setThree([]); }} className={field}>{Object.entries(AD_LANGUAGES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        </div>
        {model ? (
          <div className="mt-2 rounded-md border border-ai-200 bg-ai-50/60 p-2">
            <div className="flex flex-wrap items-end gap-2"><div className="min-w-0 flex-1 basis-56"><Field label="What should it say? The AI uses only this and the landing page"><input value={say} onChange={(e) => setSay(e.target.value)} maxLength={600} placeholder="For example: knee and hip, Dr Mehta, Saturdays in January" className={field} /></Field></div>
              <button type="button" onClick={() => void ask()} disabled={busy} className={cx(btn('ai', 'md'), 'max-lg:h-11 lg:h-9')}><BrainCircuit className="h-4 w-4" aria-hidden /><span>{busy ? 'Writing' : 'Suggest three'}</span></button></div>
            {three.length ? <ul className="mt-2 space-y-1">{three.map((x) => <li key={x}><button type="button" onClick={() => { setBody(x); setTaken(x); }} aria-pressed={body === x} className={cx('w-full whitespace-pre-line rounded-md border bg-white px-2.5 py-2 text-left text-grid hover:border-ai-400', body === x ? 'border-ai-500' : 'border-line')} lang={language} data-keep-words>{x}</button></li>)}</ul> : null}
            {error ? <p role="alert" className="mt-1.5 text-xs text-red-800">{error}</p> : null}
          </div>) : null}
        <div className="mt-2"><Field label="Text"><textarea name="body" required minLength={3} maxLength={1200} rows={PLACES[where].max > 200 ? 6 : 2} value={body} onChange={(e) => setBody(e.target.value)} lang={language} className={cx(field, '!h-auto py-2')} /></Field></div>
        <p className="mt-1" role="status"><Room place={where} body={body} /></p>
        <AdWords found={found} />
        <div className="mt-2.5 flex flex-wrap items-center gap-2"><Go name="what" value="ready" wide={false} kind={stop ? 'plain' : 'main'}>It is ready to use</Go><Go name="what" value="draft" wide={false} kind="plain">Keep it as a draft</Go><button type="button" onClick={close} className={cx(btn('quiet', 'md'), 'max-lg:h-11')}>Close</button></div>
      </Act>
    </div>
  );
}
