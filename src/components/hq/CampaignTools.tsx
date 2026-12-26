'use client';

import { useState } from 'react';
import { Copy, Download, X } from 'lucide-react';
import { addSpend, changeCampaign, dropSpend, type MarketingState } from '@/app/(staff)/marketing/actions';
import { dayMonth } from '@/lib/due';
import { formatRupees } from '@/lib/format';
import { Act, Field, field, Go, Rupees } from './step-parts';
import { btn, cx, Meter, Panel, PanelHead } from './ui';

/** The code to print and the link to paste. Every scan and every opening is counted for this campaign. */
export function CodeBox({ svg, png, link, name, opens }: { svg: string; png: string; link: string; name: string; opens: string }) {
  const [ok, setOk] = useState(false); const file = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'campaign';
  const copy = async () => { try { await navigator.clipboard.writeText(link); setOk(true); setTimeout(() => setOk(false), 2000); } catch { setOk(false); } };
  return (
    <Panel className="overflow-hidden"><PanelHead title="Code and link" />
      <div className="flex gap-3 p-3"><div className="h-32 w-32 shrink-0 rounded-md border border-line p-1 [&>svg]:h-full [&>svg]:w-full" role="img" aria-label="QR code of this campaign" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="min-w-0 flex-1 text-grid"><p className="text-xs text-slate-600">{opens} Every scan and every opening is counted here.</p><p className="mt-1.5 break-all font-medium" data-keep-words>{link}</p>
          <div className="mt-2 flex flex-wrap gap-1.5"><button type="button" onClick={copy} className={cx(btn(), 'max-lg:h-11')}><Copy className="h-3.5 w-3.5" aria-hidden /><span>{ok ? 'Copied' : 'Copy the link'}</span></button>
            <a href={png} download={`${file}.png`} className={cx(btn(), 'max-lg:h-11')}><Download className="h-3.5 w-3.5" aria-hidden /><span>Picture</span></a><a href={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} download={`${file}.svg`} className={cx(btn(), 'max-lg:h-11')}><Download className="h-3.5 w-3.5" aria-hidden /><span>For print</span></a></div></div></div>
    </Panel>
  );
}

export type Spend = { id: string; spent_on: string; amount_paise: number; description: string | null };
/** What was spent, against the budget, and the form to write down more. */
export function SpendBox({ id, today, rows, ever, budget, may }: { id: string; today: string; rows: Spend[]; ever: number; budget: number | null; may: boolean }) {
  const [all, setAll] = useState(false); const [stamp, setStamp] = useState(0); const used = budget ? Math.round((100 * ever) / budget) : null; const shown = all ? rows : rows.slice(0, 8);
  return (
    <Panel className="overflow-hidden"><PanelHead title="Money spent" note={<span data-keep-words>{formatRupees(ever)}{budget ? ` of ${formatRupees(budget)}` : ''}</span>} />
      {used !== null ? <div className="px-3 pt-3"><Meter v={used} tone={used > 100 ? 'bad' : used >= 90 ? 'warn' : 'none'} /><p className={cx('mt-1 text-xs', used > 100 ? 'font-semibold text-red-700' : 'text-slate-600')}><span data-keep-words>{used}%</span> <span>{used > 100 ? 'of the budget: more was spent than planned' : 'of the budget is used'}</span></p></div> : <p className="px-3 pt-3 text-xs text-slate-600">No budget is written down.</p>}
      {may ? <Act<MarketingState> key={stamp} action={addSpend} fields={{ campaign_id: id }} onDone={() => setStamp((v) => v + 1)} className="grid grid-cols-2 gap-2 border-b border-line p-3">
        <Rupees label="Amount" need /><Field label="Day"><input type="date" name="spent_on" required defaultValue={today} max={today} className={field} /></Field>
        <div className="col-span-2"><Field label="What for"><input name="description" maxLength={200} placeholder="For example: Meta ads, week 52" className={field} /></Field></div><div className="col-span-2"><Go>Write it down</Go></div></Act> : <div className="border-b border-line pb-3" />}
      {rows.length === 0 ? <p className="p-3 text-grid text-slate-600">Nothing is written down yet.</p> : (
        <ul className="divide-y divide-line">{shown.map((s) => (
          <li key={s.id} className="flex items-center gap-2 px-3 py-1.5 text-grid"><span className="w-14 shrink-0 whitespace-nowrap text-slate-600" data-keep-words>{dayMonth(s.spent_on)}</span><span className="min-w-0 flex-1 truncate" data-keep-words>{s.description ?? ''}</span><b className="shrink-0 font-semibold tabular-nums" data-keep-words>{formatRupees(Number(s.amount_paise))}</b>
            {may ? <Drop id={s.id} what={`${formatRupees(Number(s.amount_paise))}, ${dayMonth(s.spent_on)}`} /> : null}</li>))}</ul>)}
      {rows.length > 8 ? <button type="button" onClick={() => setAll(!all)} className={cx(btn('quiet'), 'm-2 max-lg:h-11')}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button> : null}
    </Panel>
  );
}
/** Taking out an amount asks once more, because the numbers above change with it. */
function Drop({ id, what }: { id: string; what: string }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <button type="button" onClick={() => setSure(true)} aria-label={`Take out ${what}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:h-7 lg:w-7"><X className="h-3.5 w-3.5" aria-hidden /></button>;
  return <Act<MarketingState> action={dropSpend} fields={{ id }} className="flex shrink-0 items-center gap-1"><Go wide={false} small kind="plain">Take out</Go><button type="button" onClick={() => setSure(false)} className={cx(btn('quiet'), 'max-lg:h-11')}>Keep</button></Act>;
}

export type CampaignFacts = { id: string; name: string; speciality_id: string | null; budget_paise: number | null; starts_on: string | null; ends_on: string | null; target_url: string | null; note: string | null; active: boolean };
/** Changes the campaign itself: more money, another last day, or stop it. */
export function ChangeBox({ c, page, specialities }: { c: CampaignFacts; /** A landing page is live: the code opens that one. */ page: boolean; specialities: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false); const [saved, setSaved] = useState(false);
  return (
    <Panel className="overflow-hidden"><PanelHead title="The campaign"><button type="button" onClick={() => { setOpen(!open); setSaved(false); }} aria-expanded={open} className={cx(btn(), 'max-lg:h-11')}>{open ? 'Close' : 'Change'}</button></PanelHead>
      {open ? (
        <Act<MarketingState> action={changeCampaign} fields={{ id: c.id }} onDone={() => { setOpen(false); setSaved(true); }} className="grid grid-cols-2 gap-2 p-3">
          <div className="col-span-2"><Field label="Name"><input name="name" required minLength={3} maxLength={120} defaultValue={c.name} className={field} /></Field></div>
          <Field label="First day"><input type="date" name="starts_on" defaultValue={c.starts_on ?? ''} className={field} /></Field><Field label="Last day"><input type="date" name="ends_on" defaultValue={c.ends_on ?? ''} className={field} /></Field>
          <div className="col-span-2"><Field label="About"><select name="speciality_id" defaultValue={c.speciality_id ?? ''} className={field}><option value="">Not one speciality</option>{specialities.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field></div>
          <div className="col-span-2"><Field label="Budget in rupees"><input name="budget" inputMode="numeric" defaultValue={c.budget_paise ? String(Math.round(c.budget_paise / 100)) : ''} className={field} /></Field></div>
          <div className="col-span-2"><Field label={page ? 'Page to open when the landing page is off' : 'Page the code opens (empty: the enquiry form)'}><input name="target_url" maxLength={500} defaultValue={c.target_url ?? ''} placeholder="https://" className={field} /></Field></div>
          <div className="col-span-2"><Field label="Note"><input name="note" maxLength={500} defaultValue={c.note ?? ''} className={field} /></Field></div>
          <label className="col-span-2 flex min-h-11 items-center gap-2 text-grid lg:min-h-8"><input type="checkbox" name="active" defaultChecked={c.active} className="h-5 w-5 accent-teal-700 lg:h-4 lg:w-4" /><span>The campaign is running</span></label>
          <div className="col-span-2"><Go>Save the changes</Go></div>
        </Act>) : <div className="space-y-1 p-3 text-grid">{saved ? <p role="status" className="rounded-md bg-emerald-50 px-2.5 py-1.5 text-emerald-900">Saved.</p> : null}<p className="text-slate-600">{c.note ? <span data-keep-words>{c.note}</span> : 'More money, another last day, or stop it: tap Change.'}</p></div>}
    </Panel>
  );
}
