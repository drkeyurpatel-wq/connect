'use client';

import { useState } from 'react';
import { submitAnswers, type AnswerState } from './actions';

type Q = { code: string; kind: 'scale' | 'yes_no'; text: string };
type Words = { yes: string; no: string; send: string; sending: string; worry: string; callBack: string; thanks: string; thanksCall: string;
  incomplete: string; answered: string; link: string; failed: string; low: string; high: string };

/** One question per card, big buttons, no typing needed except for an optional worry. */
export function AnswerForm({ token, questions, w }: { token: string; questions: Q[]; w: Words }) {
  const [answers, setAnswers] = useState<Record<string, number | boolean>>({});
  const [note, setNote] = useState('');
  const [callBack, setCallBack] = useState(false);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<AnswerState>({});
  const missing = questions.filter((q) => answers[q.code] === undefined).length;
  if (state.done) return <p role="status" className="mt-5 card p-5 text-lg">{state.concern ? w.thanksCall : w.thanks}</p>;
  async function send() {
    if (missing > 0) { setState({ error: 'incomplete' }); return; }
    setBusy(true);
    setState(await submitAnswers(token, answers, note, callBack));
    setBusy(false);
  }
  const pick = (code: string, v: number | boolean) => { setAnswers((a) => ({ ...a, [code]: v })); setState({}); };
  return (
    <div className="mt-5 space-y-4">
      {questions.map((q, i) => (
        <section key={q.code} className="card p-4">
          <p className="text-lg font-medium">{i + 1}. {q.text}</p>
          {q.kind === 'yes_no' ? (
            <div className="mt-3 grid grid-cols-2 gap-3">
              {[true, false].map((v) => (
                <button key={String(v)} type="button" onClick={() => pick(q.code, v)} aria-pressed={answers[q.code] === v}
                  className={`h-14 rounded-xl border text-lg font-semibold ${answers[q.code] === v ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>{v ? w.yes : w.no}</button>
              ))}
            </div>
          ) : (
            <>
              <div className="mt-3 grid grid-cols-6 gap-2 sm:grid-cols-11">
                {Array.from({ length: 11 }, (_, n) => (
                  <button key={n} type="button" onClick={() => pick(q.code, n)} aria-pressed={answers[q.code] === n} aria-label={String(n)}
                    className={`h-12 rounded-lg border text-lg font-semibold ${answers[q.code] === n ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>{n}</button>
                ))}
              </div>
            </>
          )}
        </section>
      ))}
      <section className="card p-4">
        <label className="block text-lg font-medium">{w.worry}
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-base" />
        </label>
        <label className="mt-3 flex min-h-12 items-center gap-3 text-lg">
          <input type="checkbox" checked={callBack} onChange={(e) => setCallBack(e.target.checked)} className="h-6 w-6" />{w.callBack}
        </label>
      </section>
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-base text-red-800">{w[state.error]}{state.error === 'incomplete' ? ` (${missing})` : ''}</p> : null}
      <button type="button" onClick={send} disabled={busy} className="h-14 w-full rounded-xl bg-brand px-4 text-lg font-semibold text-brand-fg disabled:opacity-60">{busy ? w.sending : w.send}</button>
    </div>
  );
}
