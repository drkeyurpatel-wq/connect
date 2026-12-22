'use client';

import { useEffect, useRef } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { FAMILY_KIND, STAFF_KINDS } from '@/lib/family';
import { addFamily, makeFamilyLink, postFamilyUpdate, stopFamily, type FamilyState } from './family-actions';

const field = 'mt-1 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base';
function Go({ label, tone = 'main' }: { label: string; tone?: 'main' | 'quiet' }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className={`min-h-12 rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-300 bg-white'}`}>{pending ? '…' : label}</button>;
}
function Msg({ s }: { s: FamilyState }) {
  if (s.error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{s.error}</p>;
  if (s.saved) return <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{s.saved}</p>;
  return null;
}

export function PostUpdateForm({ stayId }: { stayId: string }) {
  const [s, action] = useFormState<FamilyState, FormData>(postFamilyUpdate, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (s.stamp) ref.current?.reset(); }, [s.stamp]);
  return (
    <form ref={ref} action={action} className="space-y-3">
      <input type="hidden" name="stay" value={stayId} />
      <label className="block text-sm font-medium">Kind of update
        <select name="kind" defaultValue="daily" className={field}>{STAFF_KINDS.map((k) => <option key={k} value={k}>{FAMILY_KIND[k].en}</option>)}</select>
      </label>
      <label className="block text-sm font-medium">What to tell the family
        <textarea name="note" required minLength={5} maxLength={500} rows={3} placeholder="For example: comfortable, walked with support today, pain is less." className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base" />
      </label>
      <p className="text-xs text-slate-600">Plain words, no medicine names or reports. The family reads this on their phone.</p>
      <Go label="Send to the family" /><Msg s={s} />
    </form>
  );
}

export function AddFamilyForm({ stayId }: { stayId: string }) {
  const [s, action] = useFormState<FamilyState, FormData>(addFamily, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (s.stamp) ref.current?.reset(); }, [s.stamp]);
  return (
    <form ref={ref} action={action} className="space-y-3">
      <input type="hidden" name="stay" value={stayId} />
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium">Name<input name="name" required minLength={2} maxLength={80} className={field} /></label>
        <label className="block text-sm font-medium">Relation<input name="relation" required minLength={2} maxLength={40} placeholder="Son, wife…" className={field} /></label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium">Mobile<input name="mobile" required inputMode="tel" maxLength={16} className={field} /></label>
        <label className="block text-sm font-medium">Language
          <select name="language" defaultValue="gu" className={field}><option value="gu">ગુજરાતી</option><option value="hi">हिंदी</option><option value="en">English</option></select>
        </label>
      </div>
      <Go label="Add to the updates" tone="quiet" /><Msg s={s} />
    </form>
  );
}

export function StopFamilyButton({ stayId, contactId }: { stayId: string; contactId: string }) {
  const [s, action] = useFormState<FamilyState, FormData>(stopFamily, {});
  return (
    <form action={action} className="inline">
      <input type="hidden" name="stay" value={stayId} /><input type="hidden" name="contact" value={contactId} />
      <button type="submit" className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm">Stop updates</button>
      {s.error ? <span role="alert" className="ml-2 text-sm text-red-800">{s.error}</span> : null}
    </form>
  );
}

export function FamilyLinkForm({ stayId, hasLink }: { stayId: string; hasLink: boolean }) {
  const [s, action] = useFormState<FamilyState, FormData>(makeFamilyLink, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="stay" value={stayId} />
      <label className="block text-sm font-medium">Page language
        <select name="language" defaultValue="gu" className={field}><option value="gu">ગુજરાતી</option><option value="hi">हिंदी</option><option value="en">English</option></select>
      </label>
      <Go label={hasLink ? 'Make a new family link (the old one stops)' : 'Make the family link'} tone="quiet" />
      <Msg s={s} />
      {s.url && s.qr ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-medium text-emerald-900">Shown only now: send it on WhatsApp or let the family scan it. It works until three days after going home.</p>
          <div className="mx-auto mt-3 w-60 max-w-full rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: s.qr }} />
          <p className="mt-3 break-all rounded-lg bg-white p-2 text-sm">{s.url}</p>
        </div>
      ) : null}
    </form>
  );
}
