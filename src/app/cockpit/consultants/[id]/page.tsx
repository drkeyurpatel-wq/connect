import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST } from '@/lib/format';
import { readDay, todayIST } from '@/lib/appointments';
import type { GridRow } from '@/lib/cockpit';
import { StaffShell } from '@/components/staff/StaffShell';
import { ConsultantBlocks, DayRange } from '../../Parts';

/** One consultant's numbers. A consultant opens this page for their own numbers. */
export default async function ConsultantPage({ params, searchParams }: { params: { id: string }; searchParams: { from?: string; to?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  const today = todayIST();
  const to = searchParams.to ? readDay(searchParams.to) : today;
  const from = searchParams.from ? readDay(searchParams.from) : `${to.slice(0, 8)}01`;
  const { data } = await createClient().schema('crm').rpc('consultant_grid', { p_from: from, p_to: to, p_centre: null, p_speciality: null, p_consultant: params.id });
  const r = ((data ?? []) as GridRow[])[0];
  if (!r) notFound();
  return (
    <StaffShell profile={profile} activeRole={role}>
      {permissions.has('cockpit.view') ? <Link href={`/cockpit/consultants?from=${from}&to=${to}`} className="text-sm font-medium text-brand">‹ Consultants</Link> : null}
      <h1 className="mt-2 break-words text-xl font-semibold">{r.consultant_name}</h1>
      <p className="text-sm text-slate-600">{r.speciality_name} · {r.centre_name}{r.is_visiting ? ' · visiting' : ''}</p>
      <DayRange from={from} to={to} today={today} />
      <p className="mt-3 text-sm">{formatDateIST(`${from}T12:00:00+05:30`)} to {formatDateIST(`${to}T12:00:00+05:30`)}. Tap any green number to see the patients behind it.</p>
      <section className="mt-3 rounded-xl border border-slate-200 bg-white p-4"><ConsultantBlocks r={r} /></section>
    </StaffShell>
  );
}
