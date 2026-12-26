'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { BigSave, bigClass, fieldClass, Note, OneOf, Picked, Problem, Save } from '@/components/line/pick';
import { createRequest, updateRequest, type CashlessState } from './actions';

const Label = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-base font-semibold">{children}</span>;
const Rupees = ({ label, value, need }: { label: string; value?: string; need?: boolean }) => <label className="block sm:w-72"><Label>{label}</Label><input name="amount" required={need} inputMode="decimal" defaultValue={value} placeholder="₹" autoComplete="off" className={fieldClass} /></label>;
const GROUPS: [string, string][] = [['scheme', 'Government schemes'], ['insurer', 'Insurance companies'], ['tpa', 'TPAs'], ['corporate', 'Companies']];

/** Starts a request: pre-authorisation before the admission, more approval or final approval during the stay. */
export function NewRequestForm({ caseId, stayId, payers, kinds, payer, amount }: { caseId: string; stayId: string; payers: { id: string; name: string; kind: string }[]; kinds: { value: string; label: string }[]; payer: string; amount: string }) {
  const [state, action] = useFormState<CashlessState, FormData>(createRequest, {}); const v = state.values ?? {}; const [kind, setKind] = useState(v.kind ?? kinds[0]?.value ?? '');
  return (
    <form action={action} className="mt-5 max-w-2xl space-y-6">
      <input type="hidden" hidden name="case" value={caseId} /><input type="hidden" hidden name="stay" value={stayId} />
      {kinds.length > 1 ? <OneOf name="kind" label="What do we ask for?" options={kinds} value={kind} onPick={setKind} /> : <input type="hidden" hidden name="kind" value={kind} />}
      <label className="block"><Label>Insurer or scheme</Label>
        <select name="payer" required defaultValue={v.payer ?? payer} className={fieldClass} data-keep-words><option value="" disabled data-words>Pick one</option>
          {GROUPS.map(([k, label]) => { const group = payers.filter((p) => p.kind === k); return group.length ? <optgroup key={k} label={label}>{group.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup> : null; })}</select></label>
      <label className="block"><Label>Through which TPA?</Label><select name="tpa" defaultValue={v.tpa ?? ''} className={fieldClass}><option value="">No TPA</option>{payers.filter((p) => p.kind === 'tpa').map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}</select></label>
      <Rupees label="Amount to ask for" value={v.amount ?? amount} />
      <Note />
      <Problem error={state.error} />
      <Save wide>Start the request</Save>
    </form>
  );
}

type Answer = 'approved' | 'partly_approved' | 'refused' | 'query';
const SAID: Record<Answer, string> = { approved: 'Approved', partly_approved: 'Approved a part', refused: 'Refused', query: 'They asked a question' };

/** The next step of a request: sent, what the insurer answered, or our answer to their question. */
export function RequestStep({ id, status, asked, question }: { id: string; status: string; asked: string; question: string | null }) {
  const [state, action] = useFormState<CashlessState, FormData>(updateRequest, {}); const [answer, setAnswer] = useState<Answer | ''>('');
  if (status === 'to_send') return (
    <form action={action} className="space-y-4"><input type="hidden" hidden name="id" value={id} /><input type="hidden" hidden name="action" value="sent" />
      <h2 className="text-lg font-semibold">Send it to the insurer, then save here</h2>
      <Rupees label="Amount asked for" value={asked} need /><label className="block sm:w-72"><Label>Insurer’s reference number</Label><input name="claim_ref" maxLength={80} autoComplete="off" className={fieldClass} /></label>
      <Problem error={state.error} /><Save wide>It is sent</Save></form>
  );
  if (status === 'query') return (
    <form action={action} className="space-y-4"><input type="hidden" hidden name="id" value={id} /><input type="hidden" hidden name="action" value="answered" />
      <h2 className="text-lg font-semibold">The insurer asks</h2>{question ? <p className="rounded-lg bg-amber-50 px-4 py-3 text-lg" data-keep-words>{question}</p> : null}
      <Problem error={state.error} /><Save wide>We have answered</Save></form>
  );
  if (status !== 'sent') return null;
  return (
    <form action={action} className="space-y-4"><input type="hidden" hidden name="id" value={id} />
      <h2 className="text-lg font-semibold">What did the insurer answer?</h2>
      {answer === '' ? <div className="grid gap-2.5 sm:grid-cols-2">{(Object.keys(SAID) as Answer[]).map((a) => <button key={a} type="button" onClick={() => setAnswer(a)} className={bigClass}>{SAID[a]}</button>)}</div> : (
        <>
          <Picked label={SAID[answer]} onChange={() => setAnswer('')} />
          <input type="hidden" hidden name="action" value={answer === 'query' ? 'query' : 'decided'} />{answer === 'query' ? null : <input type="hidden" hidden name="outcome" value={answer} />}
          {answer === 'approved' || answer === 'partly_approved' ? <><Rupees key={answer} label="Amount approved" value={answer === 'approved' ? asked : ''} need /><Note /></>
            : <label className="block"><Label>{answer === 'query' ? 'What did they ask?' : 'Why did they refuse?'}</Label><textarea name="note" required maxLength={500} rows={2} className={`${fieldClass} py-2.5`} /></label>}
          <Problem error={state.error} /><Save wide>Save</Save>
        </>)}
    </form>
  );
}

export function Withdraw({ id }: { id: string }) {
  const [state, action] = useFormState<CashlessState, FormData>(updateRequest, {});
  return <form action={action} className="space-y-3"><input type="hidden" hidden name="id" value={id} /><label className="block"><Label>Why?</Label><input name="note" required maxLength={500} autoComplete="off" className={fieldClass} /></label><Problem error={state.error} /><BigSave name="action" value="withdrawn">Take the request back</BigSave></form>;
}
