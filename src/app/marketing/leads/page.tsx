import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST, formatDateTimeIST } from '@/lib/format';
import { readDay, todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';

const STEPS: Record<string, string> = { leads: 'Leads', contacted: 'Spoken to', appointments: 'Appointments', visits: 'OPD visits', admissions: 'Admissions' };
const uuidRe = /^[0-9a-f-]{36}$/i;
type Lead = { id: string; full_name: string; health1_id: string; mobile_masked: string | null; source_name: string; centre_name: string; stage_name: string; owner_name: string | null; created_at: string };

/** The leads behind one number on the Marketing screen. */
export default async function MarketingLeads({ searchParams }: { searchParams: { from?: string; to?: string; campaign?: string; source?: string; step?: string; name?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const filters = getFilters();
  const today = todayIST();
  const to = searchParams.to ? readDay(searchParams.to) : today;
  const from = searchParams.from ? readDay(searchParams.from) : to;
  const step = searchParams.step && searchParams.step in STEPS ? searchParams.step : 'leads';
  const campaign = searchParams.campaign && uuidRe.test(searchParams.campaign) ? searchParams.campaign : null;
  const source = searchParams.source && uuidRe.test(searchParams.source) ? searchParams.source : null;
  const crm = createClient().schema('crm');
  let rows: Lead[] = [];
  let total = 0;
  if (permissions.has('marketing.view')) {
    const { data: ids } = await crm.rpc('marketing_leads', { p_from: from, p_to: to, p_centre: filters.centre ?? null, p_campaign: campaign, p_source: source, p_step: step });
    const list = ((ids ?? []) as { lead_id: string }[]).map((x) => x.lead_id);
    total = list.length;
    if (list.length > 0) {
      const { data } = await crm.from('lead_live').select('id, full_name, health1_id, mobile_masked, source_name, centre_name, stage_name, owner_name, created_at').in('id', list.slice(0, 200)).order('created_at', { ascending: false });
      rows = (data ?? []) as Lead[];
    }
  }
  const back = `/marketing?from=${from}&to=${to}`;
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={back} className="text-sm font-medium text-brand">‹ Marketing</Link>
      <h1 className="mt-2 break-words text-xl font-semibold">{STEPS[step]}: {(searchParams.name ?? '').slice(0, 120) || 'all campaigns and sources'}</h1>
      <p className="mt-1 text-sm text-slate-700">{formatDateIST(`${from}T12:00:00+05:30`)} to {formatDateIST(`${to}T12:00:00+05:30`)} · {total} {total === 1 ? 'lead' : 'leads'}{total > rows.length ? ` · showing ${rows.length} you may see` : ''}. Practice records are left out.</p>
      {!permissions.has('marketing.view') ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include marketing numbers.</p>
      ) : rows.length === 0 ? (
        <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No leads here for these days.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {rows.map((l) => (
            <li key={l.id}>
              <Link href={`/leads/${l.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 hover:border-brand">
                <span className="block break-words text-base font-semibold">{l.full_name}</span>
                <span className="block text-sm text-slate-600">{l.health1_id}{l.mobile_masked ? ` · ${l.mobile_masked}` : ''} · {l.centre_name}</span>
                <span className="block text-sm text-slate-800">{l.stage_name} · {l.source_name} · came {formatDateTimeIST(l.created_at)}{l.owner_name ? ` · with ${l.owner_name}` : ''}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </StaffShell>
  );
}
