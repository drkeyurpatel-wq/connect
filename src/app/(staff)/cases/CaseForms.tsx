'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { fieldClass, OneOf, Problem, Save } from '@/components/line/pick';
import { buttonClass } from '@/components/line/Slip';
import { formatRupees } from '@/lib/format';
import { decideDiscount, requestDiscount, saveAdvice, shareEstimate, takeCase, type CaseState } from './actions';

type Option = { value: string; label: string };
export type Pack = { id: string; procedure_id: string; name: string; room: string; payer: string; amount: number; includes: string | null };
const PAYERS: Option[] = [
  { value: 'cash', label: 'Self-pay' }, { value: 'insurance', label: 'Insurance' }, { value: 'corporate', label: 'Company' },
  { value: 'pmjay', label: 'PMJAY' }, { value: 'other_scheme', label: 'Other scheme' },
];
const COMES_FOR: Option[] = [{ value: 'true', label: 'Operation or procedure' }, { value: 'false', label: 'Treatment, no operation' }];
const URGENCY: Option[] = [{ value: 'planned', label: 'Planned' }, { value: 'urgent', label: 'Within days' }, { value: 'emergency', label: 'Emergency' }];

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block"><span className="mb-1 block text-base font-semibold">{label}{hint ? <span className="font-normal text-slate-600"> ({hint})</span> : null}</span>{children}</label>
);
const Told = ({ state }: { state: CaseState }) => (state.notice && !state.error ? <p role="status" className="rounded-lg bg-teal-50 px-3 py-2.5 text-base font-semibold text-teal-900">{state.notice}</p> : <Problem error={state.error} />);

function Room({ rooms, value, onChange }: { rooms: string[]; value: string; onChange?: (v: string) => void }) {
  const all = value && !rooms.includes(value) ? [value, ...rooms] : rooms;
  return (
    <Field label="Room">
      <select name="room_type" {...(onChange ? { value, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value) } : { defaultValue: value })} className={fieldClass}>
        <option value="">Not decided</option>{all.map((r) => <option key={r} value={r}>{r}</option>)}
      </select>
    </Field>
  );
}

/** What the doctor advised, corrected or filled in at the desk. */
export function AdviceForm({ caseId, v, procedures, rooms }: { caseId: string; v: Record<string, string>; procedures: Option[]; rooms: string[] }) {
  const [state, action] = useFormState<CaseState, FormData>(saveAdvice, {});
  const [urgency, setUrgency] = useState(v.urgency || 'planned'); const [payer, setPayer] = useState(v.payer_type ?? ''); const [theatre, setTheatre] = useState(v.needs_theatre || 'true');
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" hidden name="case_id" value={caseId} />
      <OneOf name="needs_theatre" label="What is the admission for?" options={COMES_FOR} value={theatre} onPick={setTheatre} />
      {procedures.length > 0 ? <Field label="Operation or treatment"><select name="procedure_id" defaultValue={v.procedure_id ?? ''} className={fieldClass}><option value="">Not on the list</option>{procedures.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></Field>
        : <input type="hidden" hidden name="procedure_id" value="" />}
      <Field label="In the doctor's words"><input name="procedure_text" maxLength={200} defaultValue={v.procedure_text ?? ''} autoComplete="off" className={fieldClass} /></Field>
      <OneOf name="urgency" label="How soon?" options={URGENCY} value={urgency} onPick={setUrgency} />
      <OneOf name="payer_type" label="Who pays?" options={PAYERS} value={payer} onPick={setPayer} />
      <div className="grid gap-5 sm:grid-cols-2"><Field label="Days in hospital"><input name="expected_stay_days" inputMode="numeric" pattern="[0-9]{0,3}" defaultValue={v.expected_stay_days ?? ''} className={fieldClass} /></Field><Room rooms={rooms} value={v.room_type ?? ''} /></div>
      <Field label="Implant or special items" hint="only if needed"><input name="special_items" maxLength={300} defaultValue={v.special_items ?? ''} autoComplete="off" className={fieldClass} /></Field>
      <Told state={state} />
      <Save>Save the advice</Save>
    </form>
  );
}

/** What it will cost: a package price in one tap, or line by line. The total adds itself up; the server adds it up again. */
export function EstimateForm({ caseId, start, room: startRoom, payer: startPayer, procedureId, hasEarlier, packs, rooms }: {
  caseId: string; start: { label: string; amount: string }[]; room: string; payer: string; procedureId: string; hasEarlier: boolean; packs: Pack[]; rooms: string[];
}) {
  const [state, action] = useFormState<CaseState, FormData>(shareEstimate, {});
  const [lines, setLines] = useState(start.length ? start : [{ label: '', amount: '' }]);
  const [room, setRoom] = useState(startRoom); const [payer, setPayer] = useState(startPayer); const [pack, setPack] = useState('');
  const total = lines.reduce((sum, l) => sum + (Number(l.amount.replace(/[₹,\s]/g, '')) || 0), 0);
  const set = (i: number, key: 'label' | 'amount', value: string) => { setPack(''); setLines(lines.map((l, n) => (n === i ? { ...l, [key]: value } : l))); };
  const mine = packs.filter((p) => p.procedure_id === procedureId); const others = packs.filter((p) => p.procedure_id !== procedureId);
  const take = (id: string) => {
    const p = packs.find((x) => x.id === id); setPack(p ? id : '');
    if (!p) return;
    setLines([{ label: `${p.name}, ${p.room}`, amount: String(p.amount / 100) }]); setRoom(p.room); if (!payer) setPayer(p.payer);
  };
  const picked = packs.find((p) => p.id === pack);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" hidden name="case_id" value={caseId} /><input type="hidden" hidden name="kind" value={pack ? 'package' : 'itemised'} /><input type="hidden" hidden name="tariff_package_id" value={pack} />
      {mine.length > 0 ? (
        <fieldset><legend className="mb-2 text-base font-semibold">Package prices for this operation</legend>
          <div className="grid gap-2 sm:grid-cols-2">{mine.map((p) => (
            <button key={p.id} type="button" aria-pressed={pack === p.id} onClick={() => take(p.id)} className={`min-h-14 rounded-lg border px-4 py-2 text-left ${pack === p.id ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 bg-white hover:border-teal-700'}`}>
              <span className="block text-lg font-semibold">{formatRupees(p.amount)}</span><span className="block text-base">{p.room}</span></button>))}</div></fieldset>
      ) : null}
      {others.length > 0 ? (
        <Field label={mine.length > 0 ? 'Another package' : 'Take a package price'} hint="only if needed"><select value={others.some((p) => p.id === pack) ? pack : ''} onChange={(e) => take(e.target.value)} className={fieldClass}><option value="">Choose</option>
          {others.map((p) => <option key={p.id} value={p.id}>{p.name}, {p.room}, {formatRupees(p.amount)}</option>)}</select></Field>
      ) : null}
      {picked?.includes ? <p className="text-base text-slate-600"><span>It includes</span>: <span data-keep-words>{picked.includes}</span></p> : null}
      <OneOf name="payer_type" label="Who pays?" options={PAYERS} value={payer} onPick={setPayer} />
      <Room rooms={rooms} value={room} onChange={setRoom} />
      <fieldset><legend className="mb-2 text-base font-semibold">What it costs, in rupees</legend>
        <div className="space-y-2">{lines.map((l, i) => (
          <div key={i} className="flex gap-2">
            <input name="line_label" aria-label={`Line ${i + 1}, what for`} placeholder="Operation, stay, implant" value={l.label} onChange={(e) => set(i, 'label', e.target.value)} maxLength={120} autoComplete="off" className={`${fieldClass} min-w-0 flex-1`} />
            <span className="w-32 shrink-0"><input name="line_amount" aria-label={`Line ${i + 1}, rupees`} placeholder="₹" inputMode="decimal" value={l.amount} onChange={(e) => set(i, 'amount', e.target.value)} autoComplete="off" className={`${fieldClass} text-right`} /></span>
          </div>))}</div>
        <div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" onClick={() => setLines([...lines, { label: '', amount: '' }])} className={buttonClass('plain')}>Add a line</button>
          {lines.length > 1 ? <button type="button" onClick={() => { setPack(''); setLines(lines.slice(0, -1)); }} className={buttonClass('plain')}>Take the last line away</button> : null}
          <p className="ml-auto text-xl font-bold"><span>Total</span> <span data-keep-words>{formatRupees(Math.round(total * 100))}</span></p></div></fieldset>
      <Field label="Note" hint={hasEarlier ? 'needed if it is more than 10% higher than before' : 'only if needed'}><input name="note" maxLength={500} autoComplete="off" className={fieldClass} /></Field>
      <Told state={state} />
      <Save>{hasEarlier ? 'Save the new cost' : 'Save the cost'}</Save>
    </form>
  );
}

export function TakeForm({ caseId, me }: { caseId: string; me: string }) {
  const [state, action] = useFormState<CaseState, FormData>(takeCase, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="case_id" value={caseId} /><input type="hidden" hidden name="staff_id" value={me} />
      <Problem error={state.error} />
      <Save kind="plain">I will look after this patient</Save>
    </form>
  );
}

export function DiscountRequestForm({ caseId }: { caseId: string }) {
  const [state, action] = useFormState<CaseState, FormData>(requestDiscount, {});
  return (
    <form action={action} key={state.stamp ?? 0} className="space-y-5">
      <input type="hidden" hidden name="case_id" value={caseId} />
      <Field label="How much, in rupees?"><input name="amount" required inputMode="decimal" autoComplete="off" className={fieldClass} /></Field>
      <Field label="Why?"><input name="reason" required maxLength={500} autoComplete="off" className={fieldClass} /></Field>
      <Told state={state} />
      <Save kind="plain">Ask the unit head</Save>
    </form>
  );
}

export function DiscountDecideForm({ caseId, requestId, asked }: { caseId: string; requestId: string; asked: string }) {
  const [state, action] = useFormState<CaseState, FormData>(decideDiscount, {});
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" hidden name="case_id" value={caseId} /><input type="hidden" hidden name="request_id" value={requestId} />
      <Field label="Approve how much, in rupees?" hint={`leave empty for all of ${asked}`}><input name="approved" inputMode="decimal" autoComplete="off" className={fieldClass} /></Field>
      <Field label="Note" hint="needed if you refuse"><input name="note" maxLength={500} autoComplete="off" className={fieldClass} /></Field>
      <Problem error={state.error} />
      <div className="flex flex-wrap gap-2"><Save name="decision" value="approve">Approve</Save><Save name="decision" value="refuse" kind="plain">Refuse</Save></div>
    </form>
  );
}
