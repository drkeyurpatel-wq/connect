import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Facts, Pager } from '@/components/hq/List';
import { PatientCell, SubHead, Table } from '@/components/hq/Table';
import { btn, Chip, Panel, PanelHead } from '@/components/hq/ui';
import { todayIST } from '@/lib/appointments';
import { phoneText } from '@/lib/answers';
import { clock, dayMonth } from '@/lib/due';
import { maskMobile } from '@/lib/format';
import { place, plain } from '@/lib/line';
import { REFERRER_KIND } from '@/lib/network';
import { addressOf, pageOf, rowsOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { staffNames } from '@/lib/staff-names';
import { createClient } from '@/lib/supabase/server';
import { ReferralForm, VisitForm } from '../../NetForms';
import { ReferrerLinkForm } from '../../ReferrerLinkForm';

type R = { id: string; centre_name: string; kind: string; full_name: string; clinic_name: string | null; speciality_text: string | null; area: string | null; city: string | null; mobile: string | null; clinic_timings: string | null; tier: string; owner_name: string | null; notes: string | null; active: boolean; last_visit_at: string | null; next_visit_on: string | null; visit_due: boolean; referrals: number; referrals_90_days: number; stopped_sending: boolean; visit_reasons: string[] | null };
type Visit = { id: string; visited_at: string; notes: string; next_visit_on: string | null; latitude: number | null; longitude: number | null; visited_by: string | null };
type Sent = { id: string; person_id: string; full_name: string; health1_id: string; note: string | null; referred_on: string; share_status: boolean; seen_on: string | null; admitted_at: string | null; discharged_at: string | null; is_training: boolean };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const SIZE = 25;

/** One referring doctor: the details, the visits to them, and the patients they sent with how far each has come. */
export default async function ReferrerPage({ params, searchParams }: { params: { id: string }; searchParams: { page?: string } }) {
  const { permissions } = await requireStaff();
  if (!uuid.test(params.id) || (!permissions.has('network.view') && !permissions.has('network.manage'))) notFound();
  const crm = createClient().schema('crm'); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page, SIZE);
  const { data } = await crm.from('referrer_live').select('id, centre_name, kind, full_name, clinic_name, speciality_text, area, city, mobile, clinic_timings, tier, owner_name, notes, active, last_visit_at, next_visit_on, visit_due, referrals, referrals_90_days, stopped_sending, visit_reasons').eq('id', params.id).maybeSingle();
  const r = data as R | null; if (!r) notFound();
  const [v, s, lk] = await Promise.all([
    crm.from('referrer_visit').select('id, visited_at, notes, next_visit_on, latitude, longitude, visited_by', { count: 'exact' }).eq('referrer_id', r.id).is('deleted_at', null).order('visited_at', { ascending: false }).limit(20),
    crm.from('referral_live').select('id, person_id, full_name, health1_id, note, referred_on, share_status, seen_on, admitted_at, discharged_at, is_training', { count: 'exact' }).eq('referrer_id', r.id).order('referred_on', { ascending: false }).order('id').range(from, to),
    crm.from('referrer_link').select('created_at, last_used_at, uses, expires_at').eq('referrer_id', r.id).is('revoked_at', null).is('deleted_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const live = lk.data as { created_at: string; last_used_at: string | null; uses: number; expires_at: string } | null; const visits = (v.data ?? []) as unknown as Visit[]; const names = await staffNames(visits.map((x) => x.visited_by)); const can = permissions.has('network.manage');
  return (
    <div>
      <SubHead back="Referring doctors" backTo="/network" title={plain(r.full_name)} note={<span>{[r.speciality_text ?? REFERRER_KIND[r.kind], r.clinic_name, r.area].filter(Boolean).join(', ')}</span>}>
        {r.active ? null : <Chip>No longer in touch</Chip>}{can ? <Link href={`/network/referrers/${r.id}/edit`} className={btn()}>Change details</Link> : null}
      </SubHead>
      {r.visit_reasons?.length ? <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-grid text-amber-950"><b className="font-semibold">Visit now:</b> <span data-keep-words>{r.visit_reasons.join('. ')}.</span></p> : null}
      <Facts items={[
        { label: 'Sent in 90 days', value: r.referrals_90_days, note: r.stopped_sending ? <span className="font-semibold text-red-700">stopped sending</span> : 'patients' }, { label: 'Sent in all', value: r.referrals, note: 'patients' },
        { label: 'Last visit', value: r.last_visit_at ? dayMonth(r.last_visit_at) : 'Never' }, { label: 'Next visit', value: r.next_visit_on ? dayMonth(r.next_visit_on) : '–', tone: r.visit_due ? 'bad' : undefined, note: r.visit_due ? 'due' : undefined },
        { label: 'Importance', value: r.tier, note: 'A is highest' },
      ]} />
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3">
          <section>
            <h2 className="text-head font-semibold"><span>Patients sent</span> <span className="font-normal text-slate-500" data-keep-words>{(s.count ?? 0).toLocaleString('en-IN')}</span></h2>
            <Table rows={(s.data ?? []) as Sent[]} href={(x) => `/people/${x.person_id}`} none="No patient recorded yet." cols={[
              { key: 'p', label: 'Patient', cell: (x) => <span><PatientCell name={x.full_name} h1={x.health1_id} />{x.is_training ? <Chip>Practice</Chip> : null}</span> },
              { key: 's', label: 'Sent', cell: (x) => <span data-keep-words>{dayMonth(x.referred_on)}{x.note ? <span className="line-clamp-2 text-xs text-slate-500">{x.note}</span> : null}</span> },
              { key: 'w', label: 'How far', cell: (x) => (x.discharged_at ? <span><span>Went home</span> <span data-keep-words>{dayMonth(x.discharged_at)}</span></span> : x.admitted_at ? <span className="font-medium text-emerald-700"><span>Admitted</span> <span data-keep-words>{dayMonth(x.admitted_at)}</span></span> : x.seen_on ? <span><span>Seen in OPD</span> <span data-keep-words>{dayMonth(x.seen_on)}</span></span> : <span className="font-medium text-amber-800">Not seen yet</span>) },
              { key: 't', label: 'May the doctor be told?', cell: (x) => (x.share_status ? 'Yes' : <span className="text-slate-500">No</span>) },
            ]} />
            <Pager page={page} size={SIZE} total={s.count ?? 0} to={(p) => addressOf(`/network/referrers/${r.id}`, { page: p })} />
          </section>
          {can ? <Panel><PanelHead title="Add a patient they sent" /><div className="p-3"><ReferralForm referrerId={r.id} referrerName={r.full_name} /></div></Panel> : null}
        </div>
        <aside className="space-y-3">
          <Panel><PanelHead title="Contact" /><dl className="space-y-1 p-3 text-grid">{([['Mobile', r.mobile ? (permissions.has('contact.view') ? <a href={`tel:${r.mobile}`} className="font-medium text-teal-800 hover:underline">{phoneText(r.mobile)}</a> : maskMobile(r.mobile)) : null], ['Timings', r.clinic_timings], ['City', r.city], ['Hospital', place(r.centre_name)], ['With', plain(r.owner_name)]] as [string, React.ReactNode][]).filter(([, x]) => x).map(([k, x]) => <div key={k} className="flex gap-3"><dt className="w-20 shrink-0 text-slate-600">{k}</dt><dd className="min-w-0 break-words" data-keep-words>{x}</dd></div>)}</dl>{r.notes ? <p className="whitespace-pre-line border-t border-line p-3 text-grid" data-keep-words>{r.notes}</p> : null}</Panel>
          <Panel><PanelHead title="Visits" note={<span data-keep-words>{(v.count ?? 0).toLocaleString('en-IN')}</span>} />
            {can ? <div className="border-b border-line p-3"><VisitForm referrerId={r.id} today={todayIST()} /></div> : null}
            {visits.length === 0 ? <p className="p-3 text-grid text-slate-600">No visit noted yet.</p> : <ul className="divide-y divide-line text-grid">{visits.map((x) => (
              <li key={x.id} className="px-3 py-2"><b className="font-semibold" data-keep-words>{dayMonth(x.visited_at)}, {clock(x.visited_at)}</b>{x.visited_by && names[x.visited_by] ? <span className="text-slate-600" data-keep-words>, {plain(names[x.visited_by])}</span> : null}<span className="block whitespace-pre-line break-words" data-keep-words>{x.notes}</span>
                <span className="block text-xs text-slate-600">{x.next_visit_on ? <><span>Next visit</span> <span data-keep-words>{dayMonth(x.next_visit_on)}</span>. </> : null}{x.latitude !== null && x.longitude !== null ? <a href={`https://www.google.com/maps?q=${x.latitude},${x.longitude}`} target="_blank" rel="noopener noreferrer" className="font-medium text-teal-800 underline">Where it was noted</a> : null}</span></li>))}</ul>}
            {(v.count ?? 0) > visits.length ? <p className="border-t border-line px-3 py-2 text-xs text-slate-500"><span>The last</span> <span data-keep-words>{visits.length}</span> <span>are shown.</span></p> : null}</Panel>
          {can && r.active ? <Panel><PanelHead title="The doctor’s own link" /><div className="space-y-2 p-3 text-grid"><p className="text-slate-700">A page the doctor opens on the phone without signing in: to send a patient with a note, and to see how the patients are doing where they agreed.</p>
            <p className="text-slate-600">{live ? <><span>Works until</span> <span data-keep-words>{dayMonth(live.expires_at)}</span>. {live.uses ? <><span>Opened</span> <span data-keep-words>{live.uses}</span> <span>{live.uses === 1 ? 'time, on' : 'times, last on'}</span> <span data-keep-words>{dayMonth(live.last_used_at ?? live.created_at)}</span>.</> : <span>Not opened yet.</span>}</> : <span>No link working now.</span>}</p><ReferrerLinkForm referrerId={r.id} live={Boolean(live)} phone={r.mobile} /></div></Panel> : null}
        </aside>
      </div>
    </div>
  );
}
