'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { Check, Plus } from 'lucide-react';
import { DayPick, fieldClass, Note, OneOf, Problem, Save } from '@/components/line/pick';
import { buttonClass } from '@/components/line/Slip';
import type { Doctor } from '@/lib/answers';
import { saveAdvice, type OpdState } from '../actions';

type Test = { name: string; kind: string; item_id: string | null };
export type Advice = { tests: (Test & { urgency: string })[]; surgery: { text: string; urgency: string; is_procedure: boolean } | null; refer: { consultant_id: string | null; speciality_id: string | null; note: string | null } | null; review_on: string | null; medicines: boolean; refer_out: string | null; note: string | null };
type Common = { id: string; name: string; kind: string; fasting: boolean; own: boolean };
const SOON = [{ value: 'planned', label: 'Can be planned' }, { value: 'urgent', label: 'In the next days' }, { value: 'emergency', label: 'Today' }];
const BACK = [{ label: 'In 3 days', days: 3 }, { label: 'In 1 week', days: 7 }, { label: 'In 2 weeks', days: 14 }, { label: 'In 1 month', days: 30 }, { label: 'In 3 months', days: 90 }];

/** A part of the advice: a large tick, and below it only what that part needs. */
function Part({ on, onToggle, title, help, children }: { on: boolean; onToggle: () => void; title: string; help?: string; children?: React.ReactNode }) {
  return (
    <div className={`rounded-lg border ${on ? 'border-teal-700' : 'border-slate-300'}`}>
      <button type="button" role="checkbox" aria-checked={on} onClick={onToggle} className={`flex min-h-14 w-full items-center gap-3.5 rounded-lg px-4 py-3 text-left ${on ? 'bg-teal-50' : 'hover:bg-slate-50'}`}>
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-md border-2 ${on ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-400'}`}>{on ? <Check className="h-5 w-5" strokeWidth={3} aria-hidden /> : null}</span>
        <span><span className="block text-lg font-semibold">{title}</span>{help && on ? <span className="block text-base text-slate-600">{help}</span> : null}</span>
      </button>
      {on && children ? <div className="space-y-4 border-t border-teal-700/30 p-4">{children}</div> : null}
    </div>
  );
}

/** What did the doctor advise? One page for the whole advice. Each part goes to its own desk when it is saved. */
export function AdviceForm({ visit, common, kinds, doctors, doctorName, start }: { visit: string; common: Common[]; kinds: { code: string; name: string }[]; doctors: Doctor[]; doctorName: string; start: Advice | null }) {
  const [state, action] = useFormState<OpdState, FormData>(saveAdvice, {});
  const [medicines, setMedicines] = useState(start?.medicines ?? false);
  const [tests, setTests] = useState<Test[]>(start?.tests ?? []); const [testsOn, setTestsOn] = useState((start?.tests.length ?? 0) > 0);
  const [urgent, setUrgent] = useState(start?.tests.some((t) => t.urgency !== 'routine') ? 'urgent' : 'routine');
  const [all, setAll] = useState(false); const [other, setOther] = useState(''); const [kind, setKind] = useState(kinds[0]?.code ?? 'lab');
  const [surgeryOn, setSurgeryOn] = useState(Boolean(start?.surgery)); const [what, setWhat] = useState(start?.surgery?.text ?? ''); const [soon, setSoon] = useState(start?.surgery?.urgency ?? 'planned'); const [isOp, setIsOp] = useState(start?.surgery ? (start.surgery.is_procedure ? 'yes' : 'no') : 'yes');
  const [backOn, setBackOn] = useState(Boolean(start?.review_on)); const [back, setBack] = useState(start?.review_on ?? '');
  const [referOn, setReferOn] = useState(Boolean(start?.refer)); const [refer, setRefer] = useState(start?.refer ? start.refer.consultant_id ?? `any:${start.refer.speciality_id}` : ''); const [why, setWhy] = useState(start?.refer?.note ?? '');
  const [outOn, setOutOn] = useState(Boolean(start?.refer_out)); const [out, setOut] = useState(start?.refer_out ?? '');
  const [miss, setMiss] = useState<string | undefined>();

  const has = (name: string) => tests.some((t) => t.name.toLowerCase() === name.toLowerCase());
  const toggle = (t: Test) => setTests((l) => (l.some((x) => x.name.toLowerCase() === t.name.toLowerCase()) ? l.filter((x) => x.name.toLowerCase() !== t.name.toLowerCase()) : [...l, t]));
  const add = () => { const name = other.trim(); if (name.length > 1 && !has(name)) setTests((l) => [...l, { name, kind, item_id: null }]); setOther(''); };
  const shown = all ? common : common.slice(0, 12);
  const extra = tests.filter((t) => !shown.some((c) => c.name.toLowerCase() === t.name.toLowerCase()));
  const chip = (on: boolean) => `inline-flex min-h-12 items-center gap-2 rounded-lg border px-3.5 text-base ${on ? 'border-teal-700 bg-teal-700 font-semibold text-white' : 'border-slate-300 bg-white hover:border-teal-700'}`;
  const areas = Array.from(new Map(doctors.filter((d) => d.speciality_id).map((d) => [d.speciality_id as string, d.speciality as string])).entries()).sort((a, b) => a[1].localeCompare(b[1]));

  const typed = other.trim().length > 1 && testsOn ? [{ name: other.trim(), kind, item_id: null }] : [];
  const advice: Advice = {
    tests: testsOn ? [...tests, ...typed].map((t) => ({ ...t, urgency: urgent })) : [], surgery: surgeryOn ? { text: what.trim(), urgency: soon, is_procedure: isOp === 'yes' } : null,
    refer: referOn ? { consultant_id: refer && !refer.startsWith('any:') ? refer : null, speciality_id: refer.startsWith('any:') ? refer.slice(4) : null, note: why.trim() || null } : null,
    review_on: backOn && back ? back : null, medicines, refer_out: outOn ? out.trim() || null : null, note: null,
  };
  // Say what is missing in the words of the part it belongs to, before anything is sent.
  const missing = testsOn && advice.tests.length === 0 ? 'Pick the tests, or take the tick off "Tests".' : surgeryOn && what.trim().length < 2 ? 'Write which operation or treatment.' : backOn && !back ? 'Pick when the patient should come back.'
    : referOn && !refer ? 'Pick the other doctor.' : outOn && !out.trim() ? 'Write which hospital.' : !medicines && !testsOn && !surgeryOn && !backOn && !referOn && !outOn ? 'Tick what the doctor advised.' : undefined;

  return (
    <form action={(f) => { if (missing) { setMiss(missing); return; } setMiss(undefined); f.set('advice', JSON.stringify({ ...advice, note: String(f.get('note') ?? '').trim() || null })); action(f); }} className="space-y-3">
      <input type="hidden" hidden name="visit_id" value={visit} />
      <Part on={medicines} onToggle={() => setMedicines((v) => !v)} title="Medicines" />
      <Part on={testsOn} onToggle={() => setTestsOn((v) => !v)} title="Tests" help="Lab, scans and other tests.">
        <div className="flex flex-wrap gap-2">
          {shown.map((c) => <button key={c.id} type="button" aria-pressed={has(c.name)} onClick={() => toggle({ name: c.name, kind: c.kind, item_id: c.id })} className={chip(has(c.name))} data-keep-words>{c.name}</button>)}
          {extra.map((t) => <button key={t.name} type="button" aria-pressed onClick={() => toggle(t)} className={chip(true)} data-keep-words>{t.name}</button>)}
          {common.length > 12 && !all ? <button type="button" onClick={() => setAll(true)} className="min-h-12 px-3 text-base font-medium text-teal-800 underline underline-offset-4">More tests</button> : null}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 basis-52"><span className="mb-1 block text-base font-semibold">Another test</span><input value={other} onChange={(e) => setOther(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} maxLength={120} autoComplete="off" className={fieldClass} /></label>
          <select aria-label="Kind of test" value={kind} onChange={(e) => setKind(e.target.value)} className={`${fieldClass} !w-auto`}>{kinds.map((k) => <option key={k.code} value={k.code}>{k.name}</option>)}</select>
          <button type="button" onClick={add} className={buttonClass('plain')}><Plus className="mr-1 h-5 w-5" aria-hidden />Add</button>
        </div>
        <OneOf label="How soon?" options={[{ value: 'routine', label: 'Routine' }, { value: 'urgent', label: 'Urgent, today' }]} value={urgent} onPick={setUrgent} />
      </Part>
      <Part on={surgeryOn} onToggle={() => setSurgeryOn((v) => !v)} title="Operation or admission" help="A counsellor takes the patient from here.">
        <OneOf label="Which one?" options={[{ value: 'yes', label: 'Operation or procedure' }, { value: 'no', label: 'Admission for treatment' }]} value={isOp} onPick={setIsOp} />
        <label className="block"><span className="mb-1 block text-base font-semibold">{isOp === 'yes' ? 'Name of the operation, and the side' : 'For what?'}</span><input value={what} onChange={(e) => setWhat(e.target.value)} maxLength={200} autoComplete="off" className={fieldClass} /></label>
        <OneOf label="How soon?" options={SOON} value={soon} onPick={setSoon} />
      </Part>
      <Part on={backOn} onToggle={() => setBackOn((v) => !v)} title="Come back" help={`To ${doctorName}.`}><DayPick label="When?" from="tomorrow" value={back} quick={BACK} onPick={setBack} /></Part>
      <Part on={referOn} onToggle={() => setReferOn((v) => !v)} title="See another Health1 doctor">
        <label className="block"><span className="mb-1 block text-base font-semibold">Doctor</span>
          <select value={refer} onChange={(e) => setRefer(e.target.value)} className={fieldClass}><option value="">Pick the doctor</option>
            {areas.map(([id, name]) => <optgroup key={id} label={name}>{doctors.filter((d) => d.speciality_id === id).map((d) => <option key={d.id} value={d.id} data-keep-words>{d.name}</option>)}<option value={`any:${id}`}>Any doctor of {name}</option></optgroup>)}</select></label>
        <label className="block"><span className="mb-1 block text-base font-semibold">What for? <span className="font-normal text-slate-600">(only if needed)</span></span><input value={why} onChange={(e) => setWhy(e.target.value)} maxLength={300} autoComplete="off" className={fieldClass} /></label>
      </Part>
      <Part on={outOn} onToggle={() => setOutOn((v) => !v)} title="Go to another hospital"><label className="block"><span className="mb-1 block text-base font-semibold">Which hospital, and why?</span><input value={out} onChange={(e) => setOut(e.target.value)} maxLength={200} autoComplete="off" className={fieldClass} /></label></Part>
      <div className="pt-2"><Note /></div>
      <Problem error={miss && missing ? missing : state.error} />
      <Save wide>Save the advice</Save>
    </form>
  );
}
