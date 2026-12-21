import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST, maskMobile } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { REFERRER_KIND } from '@/lib/network';
import { StaffShell } from '@/components/staff/StaffShell';
import { ReferralForm, VisitForm } from '../../NetForms';
import { ReferrerLinkForm } from '../../ReferrerLinkForm';

type R = { id: string; centre_name: string; kind: string; full_name: string; clinic_name: string | null; speciality_text: string | null; area: string | null; city: string | null; mobile: string | null; clinic_timings: string | null; tier: string; owner_name: string | null; notes: string | null; active: boolean; last_visit_at: string | null; next_visit_on: string | null; visit_due: boolean; referrals: number; referrals_90_days: number; stopped_sending: boolean };
type Visit = { id: string; visited_at: string; notes: string; next_visit_on: string | null; latitude: number | null; longitude: number | null; by: { full_name: string } | null };
type Sent = { id: string; person_id: string; full_name: string; health1_id: string; note: string | null; referred_on: string; share_status: boolean; seen_on: string | null; admitted_at: string | null; discharged_at: string | null; is_training: boolean };
const day = (d: string | null) => (d ? formatDateIST(`${d.slice(0, 10)}T12:00:00+05:30`) : '');

/** One referrer: details, visits, and the patients they sent with where each has reached. */
export default async function ReferrerPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('referrer_live').select('id, centre_name, kind, full_name, clinic_name, speciality_text, area, city, mobile, clinic_timings, tier, owner_name, notes, active, last_visit_at, next_visit_on, visit_due, referrals, referrals_90_days, stopped_sending').eq('id', params.id).maybeSingle();
  const r = data as R | null;
  if (!r) notFound();
  const [v, s, lk] = await Promise.all([
    crm.from('referrer_visit').select('id, visited_at, notes, next_visit_on, latitude, longitude, by:visited_by(full_name)').eq('referrer_id', r.id).is('deleted_at', null).order('visited_at', { ascending: false }).limit(50),
    crm.from('referral_live').select('id, person_id, full_name, health1_id, note, referred_on, share_status, seen_on, admitted_at, discharged_at, is_training').eq('referrer_id', r.id).order('referred_on', { ascending: false }).limit(200),
    crm.from('referrer_link').select('created_at, last_used_at, uses, expires_at').eq('referrer_id', r.id).is('revoked_at', null).is('deleted_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const live = lk.data as { created_at: string; last_used_at: string | null; uses: number; expires_at: string } | null;
  const visits = (v.data ?? []) as unknown as Visit[]; const sent = (s.data ?? []) as Sent[];
  const can = permissions.has('network.manage');
  const reached = (x: Sent) => (x.discharged_at ? `Went home ${day(x.discharged_at)}` : x.admitted_at ? `Admitted ${day(x.admitted_at)}` : x.seen_on ? `Seen in OPD ${day(x.seen_on)}` : 'Not seen yet');
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/network" className="text-sm font-medium text-brand">‹ Network</Link>
      <section className={`mt-2 rounded-xl border bg-white p-4 ${r.visit_due || r.stopped_sending ? 'border-red-300' : 'border-slate-200'}`}>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="break-words text-xl font-semibold">{r.full_name}</h1>
          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold">{r.tier}</span>
          {!r.active ? <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold">No longer in touch</span> : null}
          {r.visit_due ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-900">Visit due</span> : null}
          {r.stopped_sending ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-900">Stopped sending</span> : null}
        </div>
        <p className="mt-1 text-sm text-slate-700">{[REFERRER_KIND[r.kind], r.speciality_text, r.clinic_name].filter(Boolean).join(' · ')}</p>
        <p className="text-sm text-slate-700">{[r.area, r.city, r.centre_name].filter(Boolean).join(' · ')}{r.mobile ? ` · ${permissions.has('contact.view') ? r.mobile : maskMobile(r.mobile)}` : ''}</p>
        {r.clinic_timings ? <p className="text-sm text-slate-700">Timings: {r.clinic_timings}</p> : null}
        <p className="mt-2 text-sm">{r.referrals} referred in all, {r.referrals_90_days} in the last 90 days · {r.last_visit_at ? `last visited ${day(r.last_visit_at)}` : 'never visited'}{r.next_visit_on ? ` · next visit ${day(r.next_visit_on)}` : ''}{r.owner_name ? ` · looked after by ${r.owner_name}` : ''}</p>
        {r.notes ? <p className="mt-2 whitespace-pre-line text-sm text-slate-800">{r.notes}</p> : null}
        {can ? <Link href={`/network/referrers/${r.id}/edit`} className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Change details</Link> : null}
      </section>


      {can && r.active ? (
        <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold">The doctor’s own link</h2>
          <p className="mt-1 text-sm text-slate-700">A page the doctor opens on their phone without signing in, to send a patient with a note and see how patients they sent are doing (only where the patient agreed).</p>
          <p className="mt-1 text-sm text-slate-600">{live ? `Link working since ${formatDateTimeIST(live.created_at)}, until ${day(live.expires_at)} · ${live.uses ? `opened ${live.uses} times, last ${formatDateTimeIST(live.last_used_at ?? live.created_at)}` : 'not opened yet'}` : 'No link working now.'}</p>
          <div className="mt-3 max-w-md"><ReferrerLinkForm referrerId={r.id} live={live} /></div>
        </section>
      ) : null}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold">Visits ({visits.length})</h2>
          {can ? <div className="mt-3"><VisitForm referrerId={r.id} today={todayIST()} /></div> : null}
          {visits.length === 0 ? <p className="mt-3 text-sm text-slate-600">No visit logged yet.</p> : (
            <ul className="mt-4 space-y-2">
              {visits.map((x) => (
                <li key={x.id} className="rounded-lg border border-slate-200 p-3">
                  <span className="block text-sm font-semibold">{formatDateTimeIST(x.visited_at)}{x.by ? ` · ${x.by.full_name}` : ''}</span>
                  <span className="block whitespace-pre-line break-words text-sm">{x.notes}</span>
                  <span className="block text-sm text-slate-600">{x.next_visit_on ? `Next visit ${day(x.next_visit_on)} · ` : ''}{x.latitude !== null && x.longitude !== null
                    ? <a href={`https://www.google.com/maps?q=${x.latitude},${x.longitude}`} target="_blank" rel="noopener noreferrer" className="text-brand underline">Logged from this place</a> : 'No location'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold">Patients sent ({sent.length})</h2>
          {can ? <div className="mt-3"><ReferralForm referrerId={r.id} referrerName={r.full_name} /></div> : null}
          {sent.length === 0 ? <p className="mt-3 text-sm text-slate-600">No patient recorded yet.</p> : (
            <ul className="mt-4 space-y-2">
              {sent.map((x) => (
                <li key={x.id}>
                  <Link href={`/people/${x.person_id}`} className="block rounded-lg border border-slate-200 p-3 hover:border-brand">
                    <span className="block break-words text-sm font-semibold">{x.full_name} · {x.health1_id}{x.is_training ? ' · practice' : ''}</span>
                    <span className="block text-sm">{reached(x)} · sent {day(x.referred_on)}</span>
                    <span className="block text-sm text-slate-600">{x.note ? `${x.note} · ` : ''}{x.share_status ? 'May be told the status' : 'Do not share the status'}</span>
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
