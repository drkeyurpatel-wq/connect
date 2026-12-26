'use client';

import { useState } from 'react';
import { Copy, MessageCircle } from 'lucide-react';
import { btn } from '@/components/hq/ui';
import { waLink } from '@/lib/ai';

/** A link of a patient, a visitor or a doctor, with its code. It is shown only this once: let them scan it, send it on WhatsApp, or copy it. */
export function ShowOnce({ url, qr, children, send }: { url: string; qr?: string; children: React.ReactNode; /** Whom to send it to, with the words that go with it. */ send?: { phone: string | null; text: string } }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setCopied(false); } };
  return (
    <div role="status" className="flex flex-wrap items-center gap-4 rounded-lg border border-teal-300 bg-teal-50/60 p-3">
      {qr ? <div className="qr-box w-36 shrink-0 rounded-md bg-white p-1" role="img" aria-label="Code to scan" dangerouslySetInnerHTML={{ __html: qr }} /> : null}
      <div className="min-w-0 flex-1 basis-48 space-y-2">
        <p className="text-grid font-semibold">{children}</p>
        <p className="select-all break-all text-xs text-slate-600" data-keep-words>{url}</p>
        <div className="flex flex-wrap gap-2">
          {send?.phone ? <a href={waLink(send.phone, send.text)} target="_blank" rel="noreferrer" className={`${btn('main', 'md')} max-lg:h-11`}><MessageCircle className="h-4 w-4" aria-hidden /><span>Send on WhatsApp</span></a> : null}
          <button type="button" onClick={copy} className={`${btn('plain', 'md')} max-lg:h-11`}><Copy className="h-4 w-4" aria-hidden /><span>{copied ? 'Copied' : 'Copy the link'}</span></button>
        </div>
      </div>
    </div>
  );
}
