import QRCode from 'qrcode';
import { headers } from 'next/headers';
import { createAnonClient } from '@/lib/supabase/anon';
import { formatDateTimeIST } from '@/lib/format';
import { slotsText } from '@/lib/visitor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Health1 visitor pass', robots: { index: false } };

type P = { name: string; kind: string; code: string; patient: string; ward: string | null; bed: string | null; centre: string; slots: string | null; max_visitors: number | null; expires_at: string; works: boolean };

/** The visitor's own pass: QR code to show at the gate, the pass code, the ward and bed, and visiting hours. */
export default async function VisitorPassPage({ params }: { params: { token: string } }) {
  const token = /^[0-9a-f]{36}$/.test(params.token) ? params.token : '';
  const { data } = token ? await createAnonClient().schema('crm').rpc('api_visitor_pass', { p_token: token }) : { data: null };
  const p = data as P | null;
  const shell = (body: React.ReactNode) => <main className="mx-auto min-h-screen max-w-md px-4 py-6"><p className="text-sm font-semibold text-brand">H1 Health1</p>{body}</main>;
  if (!p) return shell(<p className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-base">This pass is not known. Please ask at the hospital front desk.</p>);
  const h = headers();
  const url = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host') ?? ''}/g/${token}`;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 1, width: 220, errorCorrectionLevel: 'M' });
  return shell(
    <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm">
      <p className="text-sm text-slate-600">{p.centre}</p>
      <h1 className="mt-1 text-2xl font-semibold">{p.kind === 'attendant' ? 'Attendant pass' : 'Visitor pass'}</h1>
      <p className="mt-1 text-lg">{p.name}</p>
      <p className="text-base text-slate-700">Visiting {p.patient}{p.ward ? ` · ${p.ward}` : ''}{p.bed ? ` · bed ${p.bed}` : ''}</p>
      {p.works ? (
        <>
          <div className="mx-auto mt-4 w-56 max-w-full" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="mt-2 text-sm text-slate-600">Show this at the gate. Pass code <span className="font-mono text-lg font-bold text-slate-900">{p.code}</span></p>
          <p className="mt-3 text-sm">{p.kind === 'attendant' ? 'You may come and go at any time while the patient is in hospital.' : `Visiting hours: ${slotsText(p.slots)}${p.max_visitors ? ` · up to ${p.max_visitors} at the bedside` : ''}.`}</p>
          {p.kind === 'visitor' ? <p className="mt-1 text-xs text-slate-500">Works until {formatDateTimeIST(p.expires_at)}.</p> : null}
        </>
      ) : <p className="mt-4 rounded-lg bg-amber-50 p-3 text-base text-amber-900">This pass is no longer in use. Please ask at the front desk.</p>}
    </section>,
  );
}
