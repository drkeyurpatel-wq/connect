'use client';

import { useState } from 'react';
import { buttonClass } from './Slip';

/** A patient's or visitor's link with its QR code. It is shown only this once: let them scan it, or copy the link and send it. */
export function ShowOnce({ url, qr, children }: { url: string; qr?: string; children: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setCopied(false); } };
  return (
    <div role="status" className="rounded-lg border-2 border-teal-700 p-4 text-base">
      <p className="font-semibold">{children}</p>
      {qr ? <div className="qr-box mx-auto mt-3 w-60 max-w-full" dangerouslySetInnerHTML={{ __html: qr }} /> : null}
      <p className="mt-3 select-all break-all" data-keep-words>{url}</p>
      <button type="button" onClick={copy} className={`${buttonClass('plain')} mt-3`}>{copied ? 'Copied' : 'Copy the link'}</button>
    </div>
  );
}
