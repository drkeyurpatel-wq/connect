import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';

type Camp = { id: string; name: string; starts_on: string | null; ends_on: string | null; active: boolean; centre: { name: string } | null };

/** Health camps: pick the camp you are at and start screening. Camps are added under Marketing as a campaign of kind "Camp". */
export default async function CampsPage() {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('camp.screen') || permissions.has('marketing.view');
  let camps: Camp[] = [];
  if (can) {
    const { data } = await createClient().schema('crm').from('campaign').select('id, name, starts_on, ends_on, active, centre:centre_id(name)')
      .eq('kind', 'camp').is('deleted_at', null).order('starts_on', { ascending: false, nullsFirst: false }).limit(100);
    camps = (data ?? []) as unknown as Camp[];
  }
  const day = (d: string | null) => (d ? formatDateIST(`${d}T12:00:00+05:30`) : null);
  return (
    <StaffShell profile={profile} activeRole={role}>
      <h1 className="page-title">Health camps</h1>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include health camps.</p> : (
        <>
          <p className="mt-1 text-sm text-slate-600">Pick the camp you are at to screen people. {permissions.has('marketing.manage') ? <>New camps are added under <Link href="/marketing/new" className="font-medium text-brand">Marketing → Add campaign</Link> with the kind “Camp”.</> : 'New camps are added by the marketing team.'}</p>
          {camps.length === 0 ? <p className="mt-4 card p-4 text-sm text-slate-600">No camps yet.</p> : (
            <ul className="mt-4 space-y-2">
              {camps.map((c) => (
                <li key={c.id}>
                  <Link href={`/camps/${c.id}`} className="card flex flex-wrap items-baseline gap-x-3 p-4 hover:border-brand">
                    <span className="text-base font-semibold">{c.name}</span>
                    <span className="text-sm text-slate-600">{[c.centre?.name, day(c.starts_on), c.active ? null : 'finished'].filter(Boolean).join(' · ')}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
