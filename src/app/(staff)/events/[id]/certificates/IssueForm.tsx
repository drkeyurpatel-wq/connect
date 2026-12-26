'use client';

import { useState } from 'react';
import { Act, Field, Go } from '@/components/hq/step-parts';
import { field } from '@/components/hq/ui';
import { issueCertificates, type IssueState } from '../../actions';

/** A numbered certificate for everybody who came and has none yet. */
export function IssueForm({ eventId, due }: { eventId: string; due: number }) {
  const [said, setSaid] = useState<number | null>(null);
  return (
    <div className="p-3 text-grid">
      {due > 0 ? (
        <Act<IssueState> action={issueCertificates} fields={{ event_id: eventId }} onDone={(s) => setSaid(s.issued ?? 0)} className="space-y-2.5">
          <p><b className="font-semibold tabular-nums" data-keep-words>{due.toLocaleString('en-IN')}</b> <span>{due === 1 ? 'delegate came and has no certificate yet.' : 'delegates came and have no certificate yet.'}</span></p>
          <Field label="CME hours to print (if any)"><input name="cme_hours" type="number" inputMode="decimal" min={0} max={100} step="0.5" className={field} /></Field>
          <Go>{due === 1 ? 'Issue the certificate' : 'Issue the certificates'}</Go>
        </Act>
      ) : <p className="text-slate-700">Every registered delegate who was checked in at the gate has a certificate.</p>}
      {said !== null ? <p role="status" className="mt-2 font-medium text-emerald-800"><span data-keep-words>{said.toLocaleString('en-IN')}</span> <span>{said === 1 ? 'certificate issued.' : 'certificates issued.'}</span></p> : null}
      <p className="mt-2 text-xs text-slate-600">Nobody gets two.</p>
    </div>
  );
}
