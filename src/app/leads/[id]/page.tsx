import { CallScripts } from './CallScripts';
import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST, formatDuration } from '@/lib/format';
import { eventDetail, eventLabel } from '@/lib/event-labels';
import { StaffShell } from '@/components/staff/StaffShell';
import { AppointmentList, type AppointmentRow } from '@/components/staff/AppointmentList';
import { CallForm, CallbackForm, CloseForm, OwnerForm } from './LeadActions';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAYER: Record<string, string> = { cash: 'Self-pay', insurance: 'Insurance', corporate: 'Corporate', pmjay: 'PMJAY', other_scheme: 'Other scheme' };
const NEED: Record<string, string> = { surgical: 'Surgery or procedure', medical: 'Medical treatment', health_check: 'Health check', other: 'Something else' };
const LANGUAGE: Record<string, string> = { en: 'English', gu: 'Gujarati', hi: 'Hindi' };

/** A section that stays folded until tapped, so the screen shows only the call and the booking first. */
function Fold({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <details className="card group p-0 [&_summary::-webkit-details-marker]:hidden">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
        <span><span className="text-base font-semibold">{title}</span>{note ? <span className="ml-2 text-sm text-slate-500">{note}</span> : null}</span>
        <span aria-hidden className="text-slate-400 transition group-open:rotate-90">›</span>
      </summary>
      <div className="border-t border-slate-100 px-4 pb-4 pt-3">{children}</div>
    </details>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card p-4">
      <h2 className="text-base font-semibold">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** One lead: who, from where, what is waiting, and the actions an agent takes after each call. */
export default async function LeadPage({ params, searchParams }: { params: { id: string }; searchParams: { notice?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('lead_live').select('*').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  const lead = data as Record<string, string | number | boolean | null> & {
    id: string; person_id: string; centre_id: string; full_name: string; health1_id: string; stage_name: string; score: number;
    colour: 'green' | 'amber' | 'red' | 'none'; closed_at: string | null; owner_staff_id: string | null; created_at: string;
  };
  const canWork = permissions.has('lead.work') && !lead.closed_at;
  const canAssign = permissions.has('lead.assign') && !lead.closed_at;

  const [events, touches, calls, reasons, staff, appts] = await Promise.all([
    crm.rpc('timeline', { p_subject_type: 'lead', p_subject_id: lead.id, p_limit: 100 }),
    crm.from('touch').select('id, occurred_at, kind, utm_source, utm_campaign, landing_page_url, source:source_id(name)').eq('lead_id', lead.id).order('occurred_at', { ascending: false }).limit(20),
    crm.from('call').select('id, started_at, disposition_code, note, staff:staff_id(full_name)').eq('lead_id', lead.id).order('started_at', { ascending: false }).limit(50),
    canWork ? crm.from('lost_reason').select('code, name, needs_date').eq('applies_to', 'lead').eq('active', true).is('deleted_at', null).order('display_order') : Promise.resolve({ data: [] }),
    canAssign ? crm.from('staff').select('id, full_name').eq('active', true).is('deleted_at', null).order('full_name').limit(500) : Promise.resolve({ data: null }),
    permissions.has('appointment.view')
      ? crm.from('appointment_live').select('id, slot_start, status, consultant_name, type_name').eq('lead_id', lead.id).order('slot_start', { ascending: false }).limit(20)
      : Promise.resolve({ data: null }),
    crm.rpc('log_read', { p_table: 'lead', p_row_id: lead.id, p_person_id: lead.person_id, p_centre_id: lead.centre_id }),
  ]);
  const timeline = (events.data ?? []) as { id: string; name: string; occurred_at: string; payload: Record<string, unknown> }[];
  const touchRows = (touches.data ?? []) as unknown as { id: string; occurred_at: string; kind: string; utm_source: string | null; utm_campaign: string | null; landing_page_url: string | null; source: { name: string } | null }[];
  const callRows = (calls.data ?? []) as unknown as { id: string; started_at: string; disposition_code: string; note: string | null; staff: { full_name: string } | null }[];

  const now = Date.now();
  const left = lead.next_due_at ? (new Date(String(lead.next_due_at)).getTime() - now) / 1000 : null;
  const facts = [
    ['Came from', lead.source_name], ['Centre', lead.centre_name], ['Speciality', lead.speciality_name],
    ['Needs', lead.concern_type ? NEED[String(lead.concern_type)] : null], ['Concern', lead.concern_text],
    ['Pays by', lead.payer_type ? PAYER[String(lead.payer_type)] : null], ['Speaks', lead.preferred_language ? LANGUAGE[String(lead.preferred_language)] : null],
    ['City', lead.city], ['With', lead.owner_name ?? 'Not given to anyone'],
    ['First response', lead.first_response_seconds === null ? 'Not yet' : `${formatDuration(Number(lead.first_response_seconds))} after the enquiry`],
    ['Tries without contact', lead.attempts ? String(lead.attempts) : null],
    ['Callback', lead.callback_at ? formatDateTimeIST(String(lead.callback_at)) : null],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '') as [string, string][];
  const minCallback = new Date(now + 5.5 * 3600_000).toISOString().slice(0, 16);

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/leads" className="text-sm font-medium text-brand">‹ Enquiries</Link>
      {searchParams.notice === 'repeat' ? (
        <p className="mt-2 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">This person already had an open lead. The new enquiry was added to it.</p>
      ) : null}

      <section className="mt-2 card p-4">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="break-words page-title">{lead.full_name}</h1>
          <span className="text-base text-slate-600">{lead.health1_id}</span>
          {lead.is_training ? <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}
        </div>
        <p className="mt-1 text-base">
          <span className="font-medium">{lead.stage_name}</span>
          {lead.closed_at ? <span className="text-slate-700"> · {String(lead.lost_reason_name ?? '')}{lead.deferred_until ? `, call again on ${String(lead.deferred_until)}` : ''}</span> : null}
        </p>
        {!lead.closed_at ? (
          <p className={`mt-1 text-sm ${lead.colour === 'red' ? 'font-semibold text-red-800' : lead.colour === 'amber' ? 'font-semibold text-amber-800' : 'text-slate-700'}`}>
            {lead.next_task ? `${String(lead.next_task)} · ${left === null ? 'no time limit' : left >= 0 ? `${formatDuration(left)} left` : `${formatDuration(-left)} late`}` : 'Nothing is waiting on this enquiry.'}
          </p>
        ) : lead.close_note ? <p className="mt-1 text-sm text-slate-700">Note: {String(lead.close_note)}</p> : null}
        <p className="mt-1 text-sm text-slate-700">
          Mobile {String(lead.mobile_masked ?? 'not on record')} · Enquired {formatDateTimeIST(lead.created_at)} ·{' '}
          <Link href={`/people/${lead.person_id}`} className="font-medium text-brand">Open patient screen</Link>
        </p>
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {canWork ? <Card title="After a call"><CallForm leadId={lead.id} /></Card> : null}
          {appts.data ? (
            <Card title="Appointments">
              <AppointmentList rows={appts.data as AppointmentRow[]}
                bookHref={permissions.has('appointment.manage') && !lead.closed_at ? `/appointments/new?lead=${lead.id}` : null} />
            </Card>
          ) : null}
          {canWork ? <CallScripts specialityId={lead.speciality_id ? String(lead.speciality_id) : null} /> : null}
        </div>

        <div className="space-y-3">
          <Fold title="About this enquiry">
            <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {facts.map(([k, v]) => (
                <div key={k}><dt className="text-xs font-medium text-slate-500">{k}</dt><dd className="break-words text-sm">{v}</dd></div>
              ))}
            </dl>
          </Fold>
          {canWork ? <Fold title="Set a callback"><CallbackForm leadId={lead.id} min={minCallback} /></Fold> : null}
          {canWork && (canAssign || lead.owner_staff_id !== profile.staff_id) ? (
            <Fold title="Owner">
              <OwnerForm leadId={lead.id} me={profile.staff_id} isMine={lead.owner_staff_id === profile.staff_id}
                staff={canAssign ? ((staff.data ?? []) as { id: string; full_name: string }[]).map((s) => ({ value: s.id, label: s.full_name })) : null} />
            </Fold>
          ) : null}
          <Fold title="Calls">
            {callRows.length === 0 ? <p className="text-sm text-slate-600">No calls logged yet.</p> : (
              <ul className="space-y-2">
                {callRows.map((c) => (
                  <li key={c.id} className="text-sm">
                    <span className="font-medium">{c.disposition_code.replace(/_/g, ' ')}</span>
                    <span className="text-slate-600"> · {formatDateTimeIST(c.started_at)}{c.staff ? ` · ${c.staff.full_name}` : ''}</span>
                    {c.note ? <div className="text-slate-700">{c.note}</div> : null}
                  </li>
                ))}
              </ul>
            )}
          </Fold>
          <Fold title="What has happened">
            {timeline.length === 0 ? <p className="text-sm text-slate-600">Nothing yet.</p> : (
              <ol className="space-y-3">
                {timeline.map((e) => {
                  const detail = eventDetail(e.name, e.payload ?? {});
                  return (
                    <li key={e.id} className="border-l-2 border-slate-200 pl-3">
                      <div className="text-sm font-medium">{eventLabel(e.name)}{detail ? <span className="font-normal text-slate-600"> · {detail}</span> : null}</div>
                      <div className="text-xs text-slate-500">{formatDateTimeIST(e.occurred_at)}</div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Fold>
          <Fold title="Where they came from">
            <ul className="space-y-2">
              {touchRows.map((t) => (
                <li key={t.id} className="text-sm">
                  <span className="font-medium">{t.source?.name ?? 'Unknown'}</span>
                  <span className="text-slate-600"> · {formatDateTimeIST(t.occurred_at)}</span>
                  {t.utm_campaign || t.utm_source ? <div className="text-slate-600">Campaign: {[t.utm_source, t.utm_campaign].filter(Boolean).join(' / ')}</div> : null}
                </li>
              ))}
            </ul>
          </Fold>
          {canWork ? (
            <Fold title="Close this enquiry">
              <CloseForm leadId={lead.id} reasons={((reasons.data ?? []) as { code: string; name: string; needs_date: boolean }[]).map((r) => ({ value: r.code, label: r.name, needsDate: r.needs_date }))} />
            </Fold>
          ) : null}
        </div>
      </div>
    </StaffShell>
  );
}
