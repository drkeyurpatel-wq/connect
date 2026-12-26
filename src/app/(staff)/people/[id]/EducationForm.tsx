'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { sendEducation, type EduState } from '../education-actions';

type Item = { id: string; title: string; kind: string; stageLabel: string; kindLabel: string; reviewed: boolean; suggested: boolean };
function Go() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="min-h-12 rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60">{pending ? '…' : 'Send to the patient'}</button>;
}

export function EducationForm({ personId, items, language }: { personId: string; items: Item[]; language: string }) {
  const [s, action] = useFormState<EduState, FormData>(sendEducation, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="person" value={personId} />
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.id}>
            <label className="flex min-h-11 items-start gap-3 py-1 text-sm">
              <input type="checkbox" name="item" value={i.id} defaultChecked={i.suggested} className="mt-0.5 h-5 w-5 shrink-0" />
              <span><span className="font-medium">{i.title}</span>
                <span className="block text-xs text-slate-600">{i.kindLabel} · {i.stageLabel}{i.reviewed ? '' : ' · not yet checked by a doctor'}</span></span>
            </label>
          </li>
        ))}
      </ul>
      <label className="block text-sm font-medium">Language
        <select name="language" defaultValue={language} className="mt-1 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base"><option value="gu">ગુજરાતી</option><option value="hi">हिंदी</option><option value="en">English</option></select>
      </label>
      <Go />
      {s.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{s.error}</p> : null}
      {s.url && s.qr ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-medium text-emerald-900">Shown only now: send it on WhatsApp or let the patient scan it. It works for six months.</p>
          <div className="qr-box mx-auto mt-3 w-60 max-w-full rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: s.qr }} />
          <p className="mt-3 break-all rounded-lg bg-white p-2 text-sm">{s.url}</p>
        </div>
      ) : null}
    </form>
  );
}
