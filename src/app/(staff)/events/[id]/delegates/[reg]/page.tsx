import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { RoomBack, RoomHead, Stat } from '@/components/hq/Room';
import { btn, Chip, Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { clock, dayMonth } from '@/lib/due';
import { REG_STATUS } from '@/lib/events';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { CheckInButtons, StatusForm } from '../../../EventForms';

type Reg = { id: string; centre_id: string; programme_id: string; person_id: string; full_name: string; health1_id: string; mobile_masked: string | null; category_name: string | null; status: string; status_notes: string | null; organisation: string | null; city: string | null; speciality_text: string | null; experience_band: string | null; dietary: string | null; wants_drylab: boolean | null; referred_by: string | null; notes: string | null; needs_review: boolean; registered_at: string | null; checkins: number };
type Scan = { id: string; scan_type: string; day_number: number | null; scanned_at: string; scanned_by_name: string | null }; type Day = { id: string; day_number: number; checked_in_at: string | null; attendance_verified: boolean | null; track_codes: string[] | null };
type Msg = { id: string; message_kind: string; status: string | null; sent_at: string | null; created_at: string }; type Print = { id: string; kind: string; status: string; printed_at: string | null; requested_at: string | null }; type Cert = { id: string; certificate_number: string; issued_at: string | null };
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const SCAN: Record<string, string> = { checkin: 'Entry', food: 'Food', gift: 'Gift or kit' };
const when = (iso: string | null | undefined) => (iso ? `${dayMonth(iso)}, ${clock(iso)}` : ''); const word = (s: string) => { const w = s.replace(/_/g, ' '); return w.charAt(0).toUpperCase() + w.slice(1); };

/** What was written down, as a short table: what, more about it, when. */
function Log({ title, rows, none }: { title: string; rows: { id: string; what: string; more?: string | null; at: string }[]; none?: string }) {
  if (rows.length === 0 && !none) return null;
  return <Panel><PanelHead title={title} note={rows.length ? <span data-keep-words>{rows.length}</span> : undefined} />{rows.length === 0 ? <p className="p-3 text-grid text-slate-600">{none}</p> : <ul className="divide-y divide-line text-grid">{rows.map((r) => <li key={r.id} className="flex items-baseline gap-3 px-3 py-1.5"><span className="min-w-0 flex-1"><span className="font-medium">{r.what}</span>{r.more ? <span className="text-slate-600" data-keep-words>, {r.more}</span> : null}</span><span className="shrink-0 text-xs tabular-nums text-slate-600" data-keep-words>{r.at}</span></li>)}</ul>}</Panel>;
}

/** One delegate: who it is, check-in and badge, and everything written down for them at this event. */
export default async function DelegatePage({ params }: { params: { id: string; reg: string } }) {
  const { permissions } = await requireStaff(); if (!ID.test(params.id) || !ID.test(params.reg)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('programme_registration_live').select('id, centre_id, programme_id, person_id, full_name, health1_id, mobile_masked, category_name, status, status_notes, organisation, city, speciality_text, experience_band, dietary, wants_drylab, referred_by, notes, needs_review, registered_at, checkins').eq('id', params.reg).eq('programme_id', params.id).maybeSingle();
  const r = data as Reg | null; if (!r) notFound();
  const [, ev, scans, att, msgs, prints, cert] = await Promise.all([
    crm.rpc('log_read', { p_table: 'programme_registration', p_row_id: r.id, p_person_id: r.person_id, p_centre_id: r.centre_id }),
    crm.from('programme').select('name').eq('id', params.id).maybeSingle(),
    crm.from('programme_checkin').select('id, scan_type, day_number, scanned_at, scanned_by_name').eq('registration_id', r.id).is('deleted_at', null).order('scanned_at', { ascending: false }).limit(50),
    crm.from('programme_attendance').select('id, day_number, checked_in_at, attendance_verified, track_codes').eq('registration_id', r.id).is('deleted_at', null).order('day_number'),
    crm.from('programme_message').select('id, message_kind, status, sent_at, created_at').eq('registration_id', r.id).is('deleted_at', null).order('created_at', { ascending: false }).limit(20),
    crm.from('programme_print_job').select('id, kind, status, printed_at, requested_at').eq('registration_id', r.id).is('deleted_at', null).order('requested_at', { ascending: false }).limit(20),
    crm.from('programme_certificate').select('id, certificate_number, issued_at').eq('registration_id', r.id).is('deleted_at', null).order('issued_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const run = permissions.has('programme.manage'); const seen = (scans.data ?? []) as Scan[]; const days = (att.data ?? []) as Day[]; const c = cert.data as Cert | null; const came = seen.filter((k) => k.scan_type === 'checkin'); const path = `/events/${params.id}`; const on = r.status === 'registered'; const cameOn = new Set(came.map((k) => k.day_number ?? k.scanned_at.slice(0, 10))).size;
  return (
    <>
      <RoomBack href={path} label={(ev.data as { name: string } | null)?.name ?? 'Event'} />
      <RoomHead who={{ id: r.person_id, name: r.full_name, h1: r.health1_id, age: null, sex: null, language: null, mobile: null }} chart={permissions.has('person.view')} what={<span data-keep-words>{r.category_name ?? 'Delegate'}</span>} under={[r.speciality_text, r.experience_band, r.organisation, r.city, r.mobile_masked]}
        chips={<><Chip tone={on ? 'good' : r.status === 'pending' ? 'warn' : 'none'}>{REG_STATUS[r.status] ?? word(r.status)}</Chip>{r.needs_review ? <Chip tone="warn">Check the details</Chip> : null}</>}
        stats={<><Stat label="Registered on" value={r.registered_at ? <span data-keep-words>{dayMonth(r.registered_at)}</span> : <span>Not known</span>} /><Stat label="Came" value={cameOn ? <><span data-keep-words>{cameOn}</span> <span>{cameOn === 1 ? 'day' : 'days'}</span></> : <span>Not yet</span>} sub={came[0] ? <span data-keep-words>{when(came[0].scanned_at)}</span> : undefined} /><Stat label="Certificate" value={c ? <Link href={`${path}/certificates/${c.id}`} className="text-teal-800 underline-offset-4 hover:underline"><span data-keep-words>{c.certificate_number}</span></Link> : <span>Not issued</span>} /></>} />
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-3 max-lg:order-2">
          {r.dietary || r.wants_drylab || r.referred_by || r.notes || r.status_notes ? <Panel><PanelHead title="Written at registration" /><ul className="space-y-1 p-3 text-grid">{r.dietary ? <li><span className="text-slate-600">Food:</span> <span data-keep-words>{r.dietary}</span></li> : null}{r.wants_drylab ? <li>Wants a workshop slot</li> : null}{r.referred_by ? <li><span className="text-slate-600">Told by:</span> <span data-keep-words>{r.referred_by}</span></li> : null}{r.notes ? <li className="break-words" data-keep-words>{r.notes}</li> : null}{r.status_notes ? <li className="break-words"><span className="text-slate-600">About the status:</span> <span data-keep-words>{r.status_notes}</span></li> : null}</ul></Panel> : null}
          <Log title="At the venue" none="Not checked in yet." rows={seen.map((k) => ({ id: k.id, what: SCAN[k.scan_type] ?? word(k.scan_type), more: [k.day_number ? `day ${k.day_number}` : null, k.scanned_by_name].filter(Boolean).join(', ') || null, at: when(k.scanned_at) }))} />
          <Log title="Days chosen" rows={days.map((a) => ({ id: a.id, what: `Day ${a.day_number}`, more: [a.checked_in_at ? 'came' : 'did not check in', a.attendance_verified ? 'confirmed' : null, a.track_codes?.length ? a.track_codes.join(' ') : null].filter(Boolean).join(', '), at: when(a.checked_in_at) }))} />
          <Log title="Messages" rows={((msgs.data ?? []) as Msg[]).map((m) => ({ id: m.id, what: word(m.message_kind), more: m.status, at: when(m.sent_at ?? m.created_at) }))} />
          <Log title="Badges and prints" rows={((prints.data ?? []) as Print[]).map((x) => ({ id: x.id, what: word(x.kind), more: x.status, at: when(x.printed_at ?? x.requested_at) }))} />
        </div>
        <aside className="space-y-3">
          {run && on ? <Panel><PanelHead title="At the venue today" /><div className="p-3"><CheckInButtons eventId={params.id} registrationId={r.id} /></div></Panel> : null}
          {run && on ? <Panel><PanelHead title="Badge" /><div className="flex items-center gap-3 p-3"><div className="qr-box w-24 shrink-0" role="img" aria-label="The code on this delegate's badge" dangerouslySetInnerHTML={{ __html: await QRCode.toString(`H1EV:${r.id}`, { type: 'svg', margin: 1 }) }} /><div className="min-w-0 text-grid"><p className="text-slate-600">The gate scans this code to check the delegate in.</p><Link href={`${path}/badges?reg=${r.id}`} className={`${btn('plain', 'md')} mt-2`}>Print the badge</Link></div></div></Panel> : null}
          {run ? <Panel><PanelHead title="Status" note={REG_STATUS[r.status] ?? word(r.status)} /><div className="p-3"><StatusForm eventId={params.id} registrationId={r.id} current={r.status} statuses={['pending', 'registered', 'cancelled', 'no_show', 'rejected'].map((v) => ({ value: v, label: REG_STATUS[v] }))} /></div></Panel> : null}
        </aside>
      </div>
    </>
  );
}
