'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState } from 'react-dom';
import { Minus, Plus } from 'lucide-react';
import { Field, field, Go, Pick } from '@/components/hq/step-parts';
import { btn, cx } from '@/components/hq/ui';
import { formatRupees } from '@/lib/format';
import { caseLists, decideDiscount, packsOf, requestDiscount, saveAdvice, shareEstimate, takeCase, type CaseLists, type CaseState, type Pack } from './actions';

const PAYERS: [string, string][] = [['cash', 'Self-pay'], ['insurance', 'Insurance'], ['corporate', 'Company'], ['pmjay', 'PMJAY'], ['other_scheme', 'Other scheme']];
const COMES_FOR: [string, string][] = [['true', 'Operation or procedure'], ['false', 'Treatment, no operation']];
const URGENCY: [string, string][] = [['planned', 'Planned'], ['urgent', 'Within days'], ['emergency', 'Emergency']];
const wrong = (error?: string) => (error ? <p role="alert" className="rounded-md bg-red-50 px-2.5 py-2 text-grid text-red-800">{error}</p> : null);

/** Runs a form and tells the page when it is saved, so that every part of the page reads the new state. */
function useSaved(action: (prev: CaseState, form: FormData) => Promise<CaseState>, onDone: () => void) {
  const [state, run] = useFormState<CaseState, FormData>(action, {}); const done = useRef(onDone); done.current = onDone;
  useEffect(() => { if (state.stamp && !state.error) done.current(); }, [state.stamp, state.error]);
  return [state, run] as const;
}

/** Kinds of room and operations of this hospital: fetched when a form is opened, not with every page. */
function useLists(caseId: string): CaseLists | null {
  const [d, setD] = useState<CaseLists | null>(null);
  useEffect(() => { let on = true; void caseLists(caseId).then((x) => { if (on) setD(x); }); return () => { on = false; }; }, [caseId]);
  return d;
}
const Loading = () => <div className="h-28 animate-pulse rounded-md bg-slate-100" aria-busy="true" />;

function Room({ rooms, value, onChange }: { rooms: string[]; value: string; onChange?: (v: string) => void }) {
  const all = value && !rooms.includes(value) ? [value, ...rooms] : rooms;
  return <Field label="Room"><select name="room_type" {...(onChange ? { value, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value) } : { defaultValue: value })} className={field}><option value="">Not decided</option>{all.map((r) => <option key={r} value={r}>{r}</option>)}</select></Field>;
}

/** What the doctor advised, corrected or filled in at the desk. */
export function AdviceForm({ caseId, v, onDone, onClose }: { caseId: string; v: Record<string, string>; onDone: () => void; onClose: () => void }) {
  const [state, action] = useSaved(saveAdvice, onDone); const d = useLists(caseId);
  const [urgency, setUrgency] = useState(v.urgency || 'planned'); const [payer, setPayer] = useState(v.payer_type ?? ''); const [theatre, setTheatre] = useState(v.needs_theatre || 'true');
  if (!d) return <Loading />;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="case_id" value={caseId} />
      <Pick name="needs_theatre" label="What is the admission for?" options={COMES_FOR} value={theatre} onPick={setTheatre} />
      {d.procedures.length > 0 ? <Field label="Operation or treatment"><select name="procedure_id" defaultValue={v.procedure_id ?? ''} className={field} data-keep-words><option value="" data-words>Not on the list</option>{d.procedures.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field> : <input type="hidden" hidden name="procedure_id" value="" />}
      <Field label="In the doctor’s words"><input name="procedure_text" maxLength={200} defaultValue={v.procedure_text ?? ''} autoComplete="off" className={field} /></Field>
      <Pick name="urgency" label="How soon?" options={URGENCY} value={urgency} onPick={setUrgency} />
      <Pick name="payer_type" label="Who pays?" options={PAYERS} value={payer} onPick={setPayer} />
      <div className="grid grid-cols-2 gap-2"><Field label="Days in hospital"><input name="expected_stay_days" inputMode="numeric" pattern="[0-9]{0,3}" defaultValue={v.expected_stay_days ?? ''} className={field} /></Field><Room rooms={d.rooms} value={v.room_type ?? ''} /></div>
      <Field label="Implant or special items, if any"><input name="special_items" maxLength={300} defaultValue={v.special_items ?? ''} autoComplete="off" className={field} /></Field>
      {wrong(state.error)}
      <div className="flex gap-1.5"><Go wide={false}>Save the advice</Go><button type="button" onClick={onClose} className={cx(btn('plain', 'md'), 'max-lg:h-11')}>Back</button></div>
    </form>
  );
}

/** What it will cost: a package price in one tap, or line by line. The total adds itself up; the server adds it up again. */
export function EstimateForm({ caseId, start, room: startRoom, payer: startPayer, procedureId, hasEarlier, onDone, onClose }: {
  caseId: string; start: { label: string; amount: string }[]; room: string; payer: string; procedureId: string; hasEarlier: boolean; onDone: () => void; onClose?: () => void;
}) {
  const [state, action] = useSaved(shareEstimate, onDone); const d = useLists(caseId);
  const [lines, setLines] = useState(start.length ? start : [{ label: '', amount: '' }]); const [room, setRoom] = useState(startRoom); const [payer, setPayer] = useState(startPayer); const [picked, setPicked] = useState<Pack | null>(null);
  const [op, setOp] = useState(procedureId); const [packs, setPacks] = useState<Pack[] | null>(procedureId ? null : []);
  useEffect(() => { let on = true; if (!op) { setPacks([]); return; } setPacks(null); void packsOf(caseId, op).then((x) => { if (on) setPacks(x); }); return () => { on = false; }; }, [caseId, op]);
  if (!d) return <Loading />;
  const total = lines.reduce((sum, l) => sum + (Number(l.amount.replace(/[₹,\s]/g, '')) || 0), 0);
  const set = (i: number, key: 'label' | 'amount', value: string) => { setPicked(null); setLines(lines.map((l, n) => (n === i ? { ...l, [key]: value } : l))); };
  // Prices of whoever pays. With no price for that payer, or nobody named yet, every price is shown with its payer.
  const fit = packs?.filter((p) => p.payer === payer) ?? []; const shown = fit.length > 0 ? fit : packs ?? []; const naming = fit.length === 0;
  const take = (p: Pack) => { setPicked(p); setLines([{ label: `${p.name}, ${p.room}`, amount: String(p.amount / 100) }]); setRoom(p.room); if (!payer) setPayer(p.payer); };
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="case_id" value={caseId} /><input type="hidden" hidden name="kind" value={picked ? 'package' : 'itemised'} /><input type="hidden" hidden name="tariff_package_id" value={picked?.id ?? ''} />
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label="Who pays?"><select name="payer_type" value={payer} onChange={(e) => setPayer(e.target.value)} className={field}><option value="">Not known yet</option>{PAYERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Room rooms={d.rooms} value={room} onChange={setRoom} />
        {d.procedures.length > 0 ? <Field label="Package prices of"><select value={op} onChange={(e) => { setOp(e.target.value); setPicked(null); }} className={field} data-keep-words><option value="" data-words>Choose the operation</option>{d.procedures.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field> : null}
      </div>
      {op && packs === null ? <div className="h-14 animate-pulse rounded-md bg-slate-100" aria-busy="true" /> : shown.length > 0 ? (
        <fieldset><legend className="mb-1 text-xs font-medium text-slate-600">{payer && naming ? 'No package price for this payer. These are the prices of others:' : 'Package prices, tap one to take it'}</legend>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">{shown.map((p) => <button key={p.id} type="button" aria-pressed={picked?.id === p.id} onClick={() => take(p)} className={cx('rounded-md border px-2.5 py-1.5 text-left', picked?.id === p.id ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white hover:border-brand hover:bg-teal-50')}><span className="block text-head font-semibold tabular-nums" data-keep-words>{formatRupees(p.amount)}</span><span className="block text-xs"><span>{p.room}</span>{naming ? <>, <span>{PAYERS.find(([k]) => k === p.payer)?.[1] ?? p.payer}</span></> : null}</span></button>)}</div></fieldset>
      ) : op ? <p className="text-grid text-slate-600">No package price for this operation. Write the cost line by line.</p> : null}
      {picked?.includes ? <p className="text-grid text-slate-600"><span>It includes</span>: <span data-keep-words>{picked.includes}</span></p> : null}
      <fieldset><legend className="mb-1 text-xs font-medium text-slate-600">What it costs, in rupees</legend>
        <div className="space-y-1.5">{lines.map((l, i) => (
          <div key={i} className="flex gap-1.5">
            <input name="line_label" aria-label={`Line ${i + 1}, what for`} placeholder="Operation, stay, implant" value={l.label} onChange={(e) => set(i, 'label', e.target.value)} maxLength={120} autoComplete="off" className={cx(field, 'min-w-0 flex-1')} />
            <span className="w-32 shrink-0"><input name="line_amount" aria-label={`Line ${i + 1}, rupees`} placeholder="₹" inputMode="decimal" value={l.amount} onChange={(e) => set(i, 'amount', e.target.value)} autoComplete="off" className={cx(field, 'text-right tabular-nums')} /></span>
            <button type="button" disabled={lines.length === 1} onClick={() => { setPicked(null); setLines(lines.filter((_, n) => n !== i)); }} aria-label={`Take line ${i + 1} away`} className="grid h-11 w-9 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-30 xl:h-9"><Minus className="h-4 w-4" aria-hidden /></button>
          </div>))}</div>
        <div className="mt-1.5 flex items-center gap-2"><button type="button" onClick={() => setLines([...lines, { label: '', amount: '' }])} className={btn('quiet')}><Plus className="h-4 w-4" aria-hidden /><span>Add a line</span></button><p className="ml-auto pr-11 text-head font-semibold tabular-nums"><span className="mr-3 font-normal text-slate-600">Total</span><span data-keep-words>{formatRupees(Math.round(total * 100))}</span></p></div></fieldset>
      <Field label={hasEarlier ? 'Note (needed when it is over 10% more than before)' : 'Note, if any'}><input name="note" maxLength={500} autoComplete="off" className={field} /></Field>
      {wrong(state.error)}
      <div className="flex gap-1.5"><Go wide={false}>{hasEarlier ? 'Save the new cost' : 'Save the cost'}</Go>{onClose ? <button type="button" onClick={onClose} className={cx(btn('plain', 'md'), 'max-lg:h-11')}>Back</button> : null}</div>
    </form>
  );
}

export function TakeForm({ caseId, me, onDone }: { caseId: string; me: string; onDone: () => void }) {
  const [state, action] = useSaved(takeCase, onDone);
  return <form action={action}><input type="hidden" hidden name="case_id" value={caseId} /><input type="hidden" hidden name="staff_id" value={me} /><Go kind="plain">I will look after this patient</Go>{wrong(state.error)}</form>;
}

export function DiscountRequestForm({ caseId, onDone, onClose }: { caseId: string; onDone: () => void; onClose: () => void }) {
  const [state, action] = useSaved(requestDiscount, onDone);
  return (
    <form action={action} className="space-y-2.5 rounded-md bg-slate-50 p-2.5">
      <input type="hidden" hidden name="case_id" value={caseId} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[9rem_minmax(0,1fr)]"><Field label="How much, in rupees?"><input name="amount" required inputMode="decimal" autoComplete="off" className={field} /></Field><Field label="Why?"><input name="reason" required maxLength={500} autoComplete="off" className={field} /></Field></div>
      {wrong(state.error)}
      <div className="flex gap-1.5"><Go wide={false}>Ask the unit head</Go><button type="button" onClick={onClose} className={cx(btn('plain', 'md'), 'max-lg:h-11')}>Back</button></div>
    </form>
  );
}

/** The unit head decides in one tap; another amount or a refusal opens the fields it needs. */
export function DiscountDecideForm({ caseId, requestId, asked, onDone }: { caseId: string; requestId: string; asked: string; onDone: () => void }) {
  const [state, action] = useSaved(decideDiscount, onDone); const [how, setHow] = useState<'' | 'part' | 'refuse'>('');
  return (
    <form action={action} className="space-y-2.5">
      <input type="hidden" hidden name="case_id" value={caseId} /><input type="hidden" hidden name="request_id" value={requestId} />
      {how === '' ? <div className="flex flex-wrap gap-1.5"><Go name="decision" value="approve" wide={false}><span>Approve</span> <span data-keep-words>{asked}</span></Go><button type="button" onClick={() => setHow('part')} className={cx(btn('plain', 'md'), 'max-lg:h-11')}>Another amount</button><button type="button" onClick={() => setHow('refuse')} className={cx(btn('plain', 'md'), 'max-lg:h-11')}>Refuse</button></div> : (
        <>
          <input type="hidden" hidden name="decision" value={how === 'part' ? 'approve' : 'refuse'} />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[9rem_minmax(0,1fr)]">{how === 'part' ? <Field label="Approve, in rupees"><input name="approved" required inputMode="decimal" autoComplete="off" className={field} /></Field> : null}<Field label={how === 'refuse' ? 'Why not?' : 'Note, if any'}><input name="note" required={how === 'refuse'} maxLength={500} autoComplete="off" className={field} /></Field></div>
          <div className="flex gap-1.5"><Go wide={false}>{how === 'part' ? 'Approve this amount' : 'Refuse the discount'}</Go><button type="button" onClick={() => setHow('')} className={cx(btn('plain', 'md'), 'max-lg:h-11')}>Back</button></div>
        </>)}
      {wrong(state.error)}
    </form>
  );
}
