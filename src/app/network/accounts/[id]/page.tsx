import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST, maskMobile } from '@/lib/format';
import { ACCOUNT_KIND } from '@/lib/network';
import { StaffShell } from '@/components/staff/StaffShell';
import { ContractForm, CorporateLeadForm } from '../../NetForms';

type A = { id: string; centre_name: string; kind: string; name: string; contact_name: string | null; contact_mobile: string | null; contact_email: string | null; employee_count: number | null; credit_days: number | null; owner_name: string | null; notes: string | null; active: boolean; contract_ends_on: string | null; contract_ended: boolean; contract_ending_soon: boolean; leads: number; admissions: number };
type Contract = { id: string; title: string; starts_on: string; ends_on: string; tariff_note: string | null };
type Lead = { id: string; full_name: string; health1_id: string; stage_name: string; created_at: string; is_training: boolean };
const day = (d: string | null) => (d ? formatDateIST(`${d.slice(0, 10)}T12:00:00+05:30`) : '');

/** One corporate account: contact, contracts with their dates, and the enquiries that came through it. */
export default async function AccountPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('corporate_live').select('id, centre_name, kind, name, contact_name, contact_mobile, contact_email, employee_count, credit_days, owner_name, notes, active, contract_ends_on, contract_ended, contract_ending_soon, leads, admissions').eq('id', params.id).maybeSingle();
  const a = data as A | null;
  if (!a) notFound();
  const [k, l] = await Promise.all([
    crm.from('corporate_contract').select('id, title, starts_on, ends_on, tariff_note').eq('corporate_account_id', a.id).is('deleted_at', null).order('ends_on', { ascending: false }),
    crm.from('lead').select('id').eq('corporate_account_id', a.id).is('deleted_at', null).order('created_at', { ascending: false }).limit(200),
  ]);
  const contracts = (k.data ?? []) as Contract[];
  const ids = ((l.data ?? []) as { id: string }[]).map((x) => x.id);
  const { data: ll } = ids.length ? await crm.from('lead_live').select('id, full_name, health1_id, stage_name, created_at, is_training').in('id', ids).order('created_at', { ascending: false }) : { data: [] };
  const leads = (ll ?? []) as Lead[];
  const can = permissions.has('network.manage');
  const today = new Date().toISOString().slice(0, 10);
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/network?tab=accounts" className="text-sm font-medium text-brand">‹ Network</Link>
      <section className={`mt-2 rounded-xl border bg-white p-4 ${a.contract_ended || a.contract_ending_soon ? 'border-red-300' : 'border-slate-200'}`}>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="break-words text-xl font-semibold">{a.name}</h1>
          {!a.active ? <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold">Not active</span> : null}
          {a.contract_ended ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-900">Contract ended</span> : a.contract_ending_soon ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Contract ends soon</span> : null}
        </div>
        <p className="mt-1 text-sm text-slate-700">{ACCOUNT_KIND[a.kind]} · {a.centre_name}{a.employee_count !== null ? ` · ${a.employee_count.toLocaleString('en-IN')} employees` : ''}{a.credit_days !== null ? ` · ${a.credit_days} credit days` : ''}</p>
        <p className="text-sm text-slate-700">{[a.contact_name, a.contact_mobile ? (permissions.has('contact.view') ? a.contact_mobile : maskMobile(a.contact_mobile)) : null, a.contact_email].filter(Boolean).join(' · ') || 'No contact entered'}</p>
        <p className="mt-2 text-sm">{a.leads} {a.leads === 1 ? 'enquiry' : 'enquiries'} · {a.admissions} admitted{a.owner_name ? ` · looked after by ${a.owner_name}` : ''}. Practice records are left out of these counts.</p>
        {a.notes ? <p className="mt-2 whitespace-pre-line text-sm text-slate-800">{a.notes}</p> : null}
        {can ? <Link href={`/network/accounts/${a.id}/edit`} className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Change details</Link> : null}
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold">Contracts ({contracts.length})</h2>
          {contracts.length === 0 ? <p className="mt-2 text-sm text-slate-600">No contract entered yet.</p> : (
            <ul className="mt-3 space-y-2">
              {contracts.map((c) => (
                <li key={c.id} className="rounded-lg border border-slate-200 p-3">
                  <span className="block break-words text-sm font-semibold">{c.title}</span>
                  <span className={`block text-sm ${c.ends_on < today ? 'text-red-700' : ''}`}>{day(c.starts_on)} to {day(c.ends_on)}{c.ends_on < today ? ' · ended' : ''}</span>
                  {c.tariff_note ? <span className="block text-sm text-slate-600">{c.tariff_note}</span> : null}
                </li>
              ))}
            </ul>
          )}
          {can ? <div className="mt-4"><ContractForm accountId={a.id} /></div> : null}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold">Enquiries through this account ({leads.length})</h2>
          {can ? <div className="mt-3"><CorporateLeadForm accountId={a.id} /></div> : null}
          {leads.length === 0 ? <p className="mt-3 text-sm text-slate-600">No enquiry recorded yet.</p> : (
            <ul className="mt-4 space-y-2">
              {leads.map((x) => (
                <li key={x.id}>
                  <Link href={`/leads/${x.id}`} className="block rounded-lg border border-slate-200 p-3 hover:border-brand">
                    <span className="block break-words text-sm font-semibold">{x.full_name} · {x.health1_id}{x.is_training ? ' · practice' : ''}</span>
                    <span className="block text-sm text-slate-700">{x.stage_name} · came {formatDateTimeIST(x.created_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </StaffShell>
  );
}
