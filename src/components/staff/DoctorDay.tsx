import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { todayIST } from '@/lib/appointments';
import { formatDuration, formatTimeIST } from '@/lib/format';

type Visit = { id: string; full_name: string; health1_id: string; token_no: number | null; status: string; arrived_at: string | null; waited_seconds: number | null; outcome_name: string | null };
type Appt = { id: string; full_name: string; health1_id: string; slot_start: string; type_name: string | null; status: string };
type Stay = { id: string; full_name: string; bed_code: string | null; ward_name: string | null; day_of_stay: number | null; expected_stay_days: number | null; procedure_text: string | null; plan_is_today: boolean | null; long_stay: boolean | null; no_discharge_date: boolean | null };
type Ot = { id: string; full_name: string; procedure_text: string | null; slot_start: string; theatre_name: string; status: string; is_late: boolean | null };
type Case = { id: string; full_name: string; procedure_text: string | null; procedure_name: string | null; stage_code: string | null; stage_name: string | null; days_open: number | null; colour: string | null };

export type DoctorWords = Record<
  'title' | 'numbers' | 'opd' | 'withYou' | 'waiting' | 'notHere' | 'seen' | 'noOpd' | 'inpatients' | 'noInpatients' | 'day' | 'of' | 'noPlan' | 'longStay' | 'noDate'
  | 'needOutcome' | 'theatre' | 'noTheatre' | 'deciding' | 'noDeciding' | 'daysOpen' | 'token' | 'waited' | 'late',
  string
>;

const OT_STATUS: Record<string, string> = {
  booked: 'Booked', sent_for: 'Sent for', in_ot: 'In theatre', anaesthesia: 'Anaesthesia', started: 'Started', ended: 'Ended', out: 'Out', cancelled: 'Cancelled',
};

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="card p-4">
      <h2 className="flex items-baseline gap-2 text-lg font-semibold">{title}<span className="text-base font-normal text-slate-500">{count}</span></h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Row({ href, main, sub, tag, tone }: { href: string; main: string; sub: string; tag?: string; tone?: 'teal' | 'amber' | 'red' | 'grey' }) {
  const tagClass = tone === 'teal' ? 'bg-teal-50 text-brand' : tone === 'amber' ? 'bg-amber-100 text-amber-900' : tone === 'red' ? 'bg-red-100 text-red-900' : 'bg-slate-100 text-slate-700';
  return (
    <li>
      <Link href={href} className="-mx-2 flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 hover:bg-teal-50">
        <span className="min-w-0 flex-1">
          <span className="block break-words text-base font-medium">{main}</span>
          <span className="block text-sm text-slate-600">{sub}</span>
        </span>
        {tag ? <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${tagClass}`}>{tag}</span> : null}
      </Link>
    </li>
  );
}

const Empty = ({ text }: { text: string }) => <p className="py-2 text-sm text-slate-600">{text}</p>;

/**
 * A doctor's day on the phone: today's OPD in the order the doctor needs it, their in-patients, today's theatre list and the patients
 * still deciding about admission. Every row opens the record. The database already limits a doctor to their own patients; the lists
 * are filtered by the doctor as well so a doctor who also holds a wider role still sees only their own day here.
 */
export async function DoctorDay({ consultantId, name, w }: { consultantId: string; name: string; w: DoctorWords }) {
  const crm = createClient().schema('crm');
  const today = todayIST();
  const [visits, appts, stays, ots, cases] = await Promise.all([
    crm.from('opd_visit_live').select('id, full_name, health1_id, token_no, status, arrived_at, waited_seconds, outcome_name')
      .eq('consultant_id', consultantId).eq('visit_date', today).neq('status', 'cancelled').order('arrived_at').limit(200),
    crm.from('appointment_live').select('id, full_name, health1_id, slot_start, type_name, status')
      .eq('consultant_id', consultantId).eq('status', 'booked').gte('slot_start', `${today}T00:00:00+05:30`).lte('slot_start', `${today}T23:59:59+05:30`).order('slot_start').limit(200),
    crm.from('inpatient_live').select('id, full_name, bed_code, ward_name, day_of_stay, expected_stay_days, procedure_text, plan_is_today, long_stay, no_discharge_date')
      .eq('consultant_id', consultantId).order('ward_order').order('bed_code').limit(200),
    crm.from('ot_board_live').select('id, full_name, procedure_text, slot_start, theatre_name, status, is_late')
      .eq('consultant_id', consultantId).eq('slot_date', today).neq('status', 'cancelled').order('slot_start').limit(50),
    crm.from('admission_case_live').select('id, full_name, procedure_text, procedure_name, stage_code, stage_name, days_open, colour')
      .eq('consultant_id', consultantId).is('closed_at', null).order('advised_at').limit(100),
  ]);
  const v = (visits.data ?? []) as Visit[];
  const withYou = v.filter((x) => x.status === 'in_consult');
  const waiting = v.filter((x) => x.status === 'waiting' || x.status === 'vitals_done');
  const seen = v.filter((x) => x.status === 'consult_done' || x.status === 'left').sort((a, b) => Number(Boolean(a.outcome_name)) - Number(Boolean(b.outcome_name)));
  const notHere = (appts.data ?? []) as Appt[];
  const inpatients = (stays.data ?? []) as Stay[];
  const theatre = (ots.data ?? []) as Ot[];
  const deciding = ((cases.data ?? []) as Case[]).filter((c) => c.stage_code !== 'ADMITTED' && c.stage_code !== 'LOST');
  const noPlan = inpatients.filter((s) => s.plan_is_today === false).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{w.title}</h1>
          <p className="mt-1 text-sm text-slate-600" data-keep-words>{name}</p>
        </div>
        <Link href={`/cockpit/consultants/${consultantId}`} className="flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">{w.numbers}</Link>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <a href="#doctor-opd" className="card px-3 py-3"><span className="block text-2xl font-semibold leading-none text-brand">{waiting.length + withYou.length}</span><span className="mt-1 block text-xs text-slate-600">{w.waiting}</span></a>
        <a href="#doctor-ip" className="card px-3 py-3"><span className={`block text-2xl font-semibold leading-none ${noPlan ? 'text-amber-800' : 'text-brand'}`}>{inpatients.length}</span><span className="mt-1 block text-xs text-slate-600">{w.inpatients}</span></a>
        <a href="#doctor-ot" className="card px-3 py-3"><span className="block text-2xl font-semibold leading-none text-brand">{theatre.length}</span><span className="mt-1 block text-xs text-slate-600">{w.theatre}</span></a>
      </div>

      <div id="doctor-opd" className="scroll-mt-4">
        <Section title={w.opd} count={v.length + notHere.length}>
          {v.length + notHere.length === 0 ? <Empty text={w.noOpd} /> : (
            <ul className="divide-y divide-slate-100">
              {withYou.map((x) => <Row key={x.id} href={`/opd/${x.id}`} main={x.full_name} sub={`${w.token} ${x.token_no ?? '—'} · ${x.health1_id}`} tag={w.withYou} tone="teal" />)}
              {waiting.map((x) => (
                <Row key={x.id} href={`/opd/${x.id}`} main={x.full_name} sub={`${w.token} ${x.token_no ?? '—'} · ${w.waited} ${formatDuration(x.waited_seconds ?? 0)}`}
                  tag={w.waiting} tone={(x.waited_seconds ?? 0) > 45 * 60 ? 'red' : (x.waited_seconds ?? 0) > 20 * 60 ? 'amber' : 'grey'} />
              ))}
              {notHere.map((x) => <Row key={x.id} href={`/appointments/${x.id}`} main={x.full_name} sub={`${formatTimeIST(x.slot_start)}${x.type_name ? ` · ${x.type_name}` : ''}`} tag={w.notHere} tone="grey" />)}
              {seen.map((x) => (
                <Row key={x.id} href={`/opd/${x.id}`} main={x.full_name} sub={x.outcome_name ?? x.health1_id}
                  tag={x.outcome_name ? w.seen : w.needOutcome} tone={x.outcome_name ? 'grey' : 'amber'} />
              ))}
            </ul>
          )}
        </Section>
      </div>

      <div id="doctor-ip" className="scroll-mt-4">
        <Section title={w.inpatients} count={inpatients.length}>
          {inpatients.length === 0 ? <Empty text={w.noInpatients} /> : (
            <ul className="divide-y divide-slate-100">
              {inpatients.map((s) => (
                <Row key={s.id} href={`/inpatients/${s.id}`} main={`${s.bed_code ?? '—'} · ${s.full_name}`}
                  sub={[s.day_of_stay ? `${w.day} ${s.day_of_stay}${s.expected_stay_days ? ` ${w.of} ${s.expected_stay_days}` : ''}` : null, s.procedure_text].filter(Boolean).join(' · ')}
                  tag={s.plan_is_today === false ? w.noPlan : s.long_stay ? w.longStay : s.no_discharge_date ? w.noDate : undefined}
                  tone={s.plan_is_today === false || s.long_stay ? 'amber' : 'grey'} />
              ))}
            </ul>
          )}
        </Section>
      </div>

      <div id="doctor-ot" className="scroll-mt-4">
        <Section title={w.theatre} count={theatre.length}>
          {theatre.length === 0 ? <Empty text={w.noTheatre} /> : (
            <ul className="divide-y divide-slate-100">
              {theatre.map((o) => (
                <Row key={o.id} href="/ot" main={`${formatTimeIST(o.slot_start)} · ${o.full_name}`} sub={[o.procedure_text, o.theatre_name].filter(Boolean).join(' · ')}
                  tag={o.is_late ? w.late : OT_STATUS[o.status] ?? o.status} tone={o.is_late ? 'red' : o.status === 'booked' ? 'grey' : 'teal'} />
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title={w.deciding} count={deciding.length}>
        {deciding.length === 0 ? <Empty text={w.noDeciding} /> : (
          <ul className="divide-y divide-slate-100">
            {deciding.map((c) => (
              <Row key={c.id} href={`/cases/${c.id}`} main={c.full_name} sub={[c.procedure_name ?? c.procedure_text, c.stage_name].filter(Boolean).join(' · ')}
                tag={c.days_open !== null ? `${c.days_open} ${w.daysOpen}` : undefined} tone={c.colour === 'red' ? 'red' : c.colour === 'amber' ? 'amber' : 'grey'} />
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
