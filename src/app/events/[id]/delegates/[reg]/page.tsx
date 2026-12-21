import Link from 'next/link';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST } from '@/lib/format';
import { REG_STATUS } from '@/lib/events';
import { StaffShell } from '@/components/staff/StaffShell';
import { CheckInButton, StatusForm } from '../../../EventForms';

type Reg = { id: string; centre_id: string; programme_id: string; person_id: string; full_name: string; health1_id: string; mobile_masked: string | null; category_name: string | null; status: string; status_notes: string | null; organisation: string | null; city: string | null; speciality_text: string | null; experience_band: string | null; dietary: string | null; wants_drylab: boolean | null; referred_by: string | null; notes: string | null; needs_review: boolean; registered_at: string | null; checkins: number };

/** One delegate: who they are, their status, check-in, and everything recorded for them at this event. */
export default async function DelegatePage({ params }: { params: { id: string; reg: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('programme_registration_live')
    .select('id, centre_id, programme_id, person_id, full_name, health1_id, mobile_masked, category_name, status, status_notes, organisation, city, speciality_text, experience_band, dietary, wants_drylab, referred_by, notes, needs_review, registered_at, checkins')
    .eq('id', params.reg).eq('programme_id', params.id).maybeSingle();
  const r = data as Reg | null;
  if (!r) notFound();
  await crm.rpc('log_read', { p_table: 'programme_registration', p_row_id: r.id, p_person_id: r.person_id, p_centre_id: r.centre_id });
  const [ev, scans, att, msgs, prints] = await Promise.all([
    crm.from('programme').select('name').eq('id', params.id).maybeSingle(),
    crm.from('programme_checkin').select('id, scan_type, day_number, scanned_at, scanned_by_name').eq('registration_id', r.id).is('deleted_at', null).order('scanned_at', { ascending: false }).limit(50),
    crm.from('programme_attendance').select('id, day_number, checked_in_at, attendance_verified, track_codes').eq('registration_id', r.id).is('deleted_at', null).order('day_number'),
    crm.from('programme_message').select('id, message_kind, status, sent_at, created_at').eq('registration_id', r.id).is('deleted_at', null).order('created_at', { ascending: false }).limit(20),
    crm.from('programme_print_job').select('id, kind, status, printed_at, requested_at').eq('registration_id', r.id).is('deleted_at', null).order('requested_at', { ascending: false }).limit(20),
  ]);
  const canManage = permissions.has('programme.manage');
  const SCAN: Record<string, string> = { checkin: 'Entry', food: 'Food', gift: 'Gift or kit' };
  const facts = [r.speciality_text, r.experience_band, r.organisation, r.city].filter(Boolean);
  const scanRows = (scans.data ?? []) as { id: string; scan_type: string; day_number: number | null; scanned_at: string; scanned_by_name: string | null }[];
  const attRows = (att.data ?? []) as { id: string; day_number: number; checked_in_at: string | null; attendance_verified: boolean | null; track_codes: string[] | null }[];
  const msgRows = (msgs.data ?? []) as { id: string; message_kind: string; status: string | null; sent_at: string | null; created_at: string }[];
  const printRows = (prints.data ?? []) as { id: string; kind: string; status: string; printed_at: string | null; requested_at: string | null }[];

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/events/${params.id}`} className="text-sm font-medium text-brand">‹ {(ev.data as { name: string } | null)?.name ?? 'Event'}</Link>
      <section className="mt-2 rounded-xl border border-slate-200 bg-white p-4">
        <h1 className="break-words text-xl font-semibold">{r.full_name}</h1>
        <p className="text-sm text-slate-700">{r.health1_id}{r.mobile_masked ? ` · mobile ${r.mobile_masked}` : ''}</p>
        {facts.length ? <p className="break-words text-sm text-slate-700">{facts.join(' · ')}</p> : null}
        <p className={`mt-2 text-base font-semibold ${r.status === 'registered' ? '' : 'text-amber-900'}`}>{REG_STATUS[r.status] ?? r.status}{r.category_name ? ` · ${r.category_name}` : ''}</p>
        {r.status_notes ? <p className="break-words text-sm text-slate-700">{r.status_notes}</p> : null}
        <p className="text-sm text-slate-700">Registered {r.registered_at ? formatDateIST(r.registered_at) : ''}{r.dietary ? ` · food: ${r.dietary}` : ''}{r.wants_drylab ? ' · wants a workshop slot' : ''}{r.referred_by ? ` · referred by ${r.referred_by}` : ''}</p>
        {r.needs_review ? <p className="mt-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">The details typed at registration need a look (for example the mobile number).</p> : null}
        {r.notes ? <p className="mt-1 break-words text-sm text-slate-700">{r.notes}</p> : null}
        <Link href={`/people/${r.person_id}`} className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Person screen</Link>
      </section>

      {canManage && r.status === 'registered' ? (
        <section className="mt-4 flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={await QRCode.toDataURL(`H1EV:${r.id}`, { margin: 1, width: 200 })} alt="This delegate's QR code" width={96} height={96} />
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Badge</h2>
            <p className="text-sm text-slate-600">The gate scans this code to check the delegate in.</p>
            <Link href={`/events/${params.id}/badges?reg=${r.id}`} className="mt-2 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Print the badge</Link>
          </div>
        </section>
      ) : null}

      {canManage && r.status === 'registered' ? (
        <section className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold">At the venue today</h2>
          <CheckInButton eventId={params.id} registrationId={r.id} kind="checkin" label="Check in" />
          <div className="grid grid-cols-2 gap-2">
            <CheckInButton eventId={params.id} registrationId={r.id} kind="food" label="Food given" tone="quiet" />
            <CheckInButton eventId={params.id} registrationId={r.id} kind="gift" label="Kit given" tone="quiet" />
          </div>
        </section>
      ) : null}

      {canManage ? (
        <details className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
          <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold">Change status</summary>
          <div className="mt-3"><StatusForm eventId={params.id} registrationId={r.id} current={r.status} statuses={['pending', 'registered', 'cancelled', 'no_show', 'rejected'].map((v) => ({ value: v, label: REG_STATUS[v] }))} /></div>
        </details>
      ) : null}

      <section className="mt-5">
        <h2 className="text-base font-semibold">Check-ins ({scanRows.length})</h2>
        {scanRows.length === 0 ? <p className="mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Not checked in yet.</p> : (
          <ul className="mt-2 space-y-1 text-sm">{scanRows.map((k) => <li key={k.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2">{SCAN[k.scan_type] ?? k.scan_type}{k.day_number ? ` · day ${k.day_number}` : ''} · {formatDateTimeIST(k.scanned_at)}{k.scanned_by_name ? ` · by ${k.scanned_by_name}` : ''}</li>)}</ul>
        )}
      </section>
      {attRows.length > 0 ? (
        <section className="mt-5"><h2 className="text-base font-semibold">Days chosen</h2>
          <ul className="mt-2 space-y-1 text-sm">{attRows.map((a) => <li key={a.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2">Day {a.day_number} · {a.checked_in_at ? `came, ${formatDateTimeIST(a.checked_in_at)}` : 'did not check in'}{a.track_codes?.length ? ` · ${a.track_codes.join(', ')}` : ''}</li>)}</ul>
        </section>
      ) : null}
      {msgRows.length > 0 ? (
        <section className="mt-5"><h2 className="text-base font-semibold">Messages sent</h2>
          <ul className="mt-2 space-y-1 text-sm">{msgRows.map((m) => <li key={m.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2">{m.message_kind.replace(/_/g, ' ')} · {m.status ?? ''} · {formatDateTimeIST(m.sent_at ?? m.created_at)}</li>)}</ul>
        </section>
      ) : null}
      {printRows.length > 0 ? (
        <section className="mt-5"><h2 className="text-base font-semibold">Badges and prints</h2>
          <ul className="mt-2 space-y-1 text-sm">{printRows.map((x) => <li key={x.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2">{x.kind} · {x.status}{x.printed_at ? ` · ${formatDateTimeIST(x.printed_at)}` : ''}</li>)}</ul>
        </section>
      ) : null}
    </StaffShell>
  );
}
