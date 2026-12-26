import Link from '@/components/shared/Link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatRupees } from '@/lib/format';
import { addDays, todayIST } from '@/lib/appointments';
import { CAMPAIGN_KIND, costPer, type ReturnRow } from '@/lib/marketing';
import { StaffShell } from '@/components/staff/StaffShell';
import { SpendForm } from '../MarketingForms';

type Campaign = { id: string; name: string; code: string; kind: string; short_code: string | null; target_url: string | null; budget_paise: number | null; starts_on: string | null; ends_on: string | null; note: string | null; active: boolean; created_at: string; source: { name: string } | null };

/** One campaign: its QR code and short link, what it has brought in, and the spend entered against it. */
export default async function CampaignPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('marketing.view')) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('campaign').select('id, name, code, kind, short_code, target_url, budget_paise, starts_on, ends_on, note, active, created_at, source:source_id(name)').eq('id', params.id).is('deleted_at', null).maybeSingle();
  const { data: lp } = await crm.from('landing_page').select('id').eq('campaign_id', params.id).eq('status', 'published').is('deleted_at', null).limit(1).maybeSingle();
  const livePage = !!lp;
  const c = data as unknown as Campaign | null;
  if (!c) notFound();
  const today = todayIST();
  const from = (c.starts_on ?? c.created_at.slice(0, 10)) < addDays(today, -365) ? addDays(today, -365) : (c.starts_on ?? c.created_at.slice(0, 10));
  const [ret, spend] = await Promise.all([
    crm.rpc('marketing_return', { p_from: from, p_to: today, p_centre: null }),
    crm.from('offline_spend').select('id, spent_on, amount_paise, description').eq('campaign_id', c.id).is('deleted_at', null).order('spent_on', { ascending: false }).limit(1000),
  ]);
  const row = ((ret.data ?? []) as ReturnRow[]).find((r) => r.campaign_id === c.id);
  const n = { clicks: Number(row?.clicks ?? 0), leads: Number(row?.leads ?? 0), contacted: Number(row?.contacted ?? 0), appointments: Number(row?.appointments ?? 0), visits: Number(row?.visits ?? 0), admissions: Number(row?.admissions ?? 0) };
  const spends = (spend.data ?? []) as { id: string; spent_on: string; amount_paise: number; description: string | null }[];
  const spent = spends.reduce((t, s) => t + Number(s.amount_paise), 0);
  const h = headers();
  const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host') ?? ''}`;
  const link = c.short_code ? `${origin}/go/${c.short_code}` : null;
  const qr = link ? await QRCode.toString(link, { type: 'svg', margin: 2, width: 260, errorCorrectionLevel: 'M' }) : null;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/marketing" className="text-sm font-medium text-brand">‹ Marketing</Link>
      <section className="mt-2 card p-4">
        <h1 className="break-words page-title">{c.name}</h1>
        <p className="text-sm text-slate-700">{CAMPAIGN_KIND[c.kind] ?? c.kind} · leads counted under {c.source?.name}{c.starts_on ? ` · from ${formatDateIST(c.starts_on)}` : ''}{c.ends_on ? ` to ${formatDateIST(c.ends_on)}` : ''}</p>
        {c.note ? <p className="mt-1 break-words text-sm text-slate-700">{c.note}</p> : null}
        {c.kind === 'camp' ? <Link href={`/camps/${c.id}`} className="mt-3 inline-flex h-11 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-brand-fg">Screening at this camp</Link> : null}
      </section>

      {link && qr ? (
        <section className="mt-4 card p-4">
          <h2 className="text-base font-semibold">QR code and short link</h2>
          <p className="mt-1 text-sm text-slate-700">Print this code on the hoarding, ad or banner. {livePage ? 'It opens this campaign\'s landing page.' : c.target_url ? 'It opens the page you chose.' : 'It opens the Health1 enquiry form.'} Every scan and every enquiry is counted for this campaign.</p>
          <div className="mt-3 w-64 max-w-full rounded-lg border border-slate-200 bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="mt-2 break-all rounded-lg bg-slate-100 px-3 py-3 text-base font-medium">{link}</p>
          <p className="mt-1 text-sm text-slate-600">To save the code, press and hold it on a phone, or right-click it on a computer.</p>
        </section>
      ) : null}

      <section className="mt-4 card p-4">
        <h2 className="text-base font-semibold">What it has brought in since {formatDateIST(from)}</h2>
        <div className="mt-2 grid grid-cols-3 gap-3 text-sm">
          {[['Opened', n.clicks], ['Leads', n.leads], ['Spoken to', n.contacted], ['Appointments', n.appointments], ['OPD visits', n.visits], ['Admissions', n.admissions]].map(([label, v]) => (
            <div key={String(label)}><span className="block text-2xl font-semibold">{v}</span><span className="block text-slate-600">{label}</span></div>
          ))}
        </div>
        <p className="mt-3 text-sm text-slate-800">Spend {formatRupees(spent)}{c.budget_paise ? ` of ${formatRupees(Number(c.budget_paise))} budget` : ''} · per lead {costPer(spent, n.leads)} · per admission {costPer(spent, n.admissions)}</p>
      </section>

      <section className="mt-4 card p-4">
        <h2 className="mb-3 text-base font-semibold">Spend</h2>
        {permissions.has('marketing.manage') ? <SpendForm campaignId={c.id} today={today} /> : null}
        {spends.length === 0 ? <p className="mt-3 text-sm text-slate-600">No spend entered yet.</p> : (
          <ul className="mt-3 space-y-1 text-sm">
            {spends.map((s) => (
              <li key={s.id} className="flex justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2">
                <span className="min-w-0 break-words">{formatDateIST(s.spent_on)}{s.description ? ` · ${s.description}` : ''}</span><span className="shrink-0 font-medium">{formatRupees(Number(s.amount_paise))}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </StaffShell>
  );
}
