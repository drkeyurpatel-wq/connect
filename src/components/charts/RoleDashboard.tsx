import { createClient } from '@/lib/supabase/server';
import { getPermissions } from '@/lib/staff';
import type { Breakdown, DayRow } from '@/lib/chart';
import { TrendChart } from './TrendChart';
import { BarList } from './BarList';
import { ShareBar } from './ShareBar';
import { Funnel } from './Funnel';
import { ActivityFeed } from './ActivityFeed';
import { TodayLists, type Lists } from './TodayLists';
import { RangePicker } from './RangePicker';

export type DashKind = 'manager' | 'callcentre' | 'frontdesk' | 'hospital' | 'doctor';

/** Which dashboard a role sees. */
export function dashKind(roleCode: string, isDoctor: boolean): DashKind | null {
  if (isDoctor) return 'doctor';
  if (['cmd', 'unit_head', 'medical_director', 'app_admin', 'team_lead', 'marketing_head'].includes(roleCode)) return 'manager';
  if (['call_centre_agent', 'call_centre_head', 'followup_desk'].includes(roleCode)) return 'callcentre';
  if (['nursing_incharge', 'room_coordinator', 'ot_coordinator', 'admission_desk', 'cashless_desk', 'billing', 'patient_coordinator', 'diagnostics_desk'].includes(roleCode)) return 'hospital';
  if (['front_desk', 'counsellor'].includes(roleCode)) return 'frontdesk';
  return null;
}

/**
 * The charts, the activity feed and today's lists under a home screen's number cards, chosen for the role. Everything is read
 * with the signed-in person's own rights, so a doctor sees only their own patients.
 */
export async function RoleDashboard({ kind, centreId, days, base = '/' }: { kind: DashKind; centreId: string | null; days: number; base?: string }) {
  const crm = createClient().schema('crm');
  const permissions = await getPermissions();
  const has = (p: string) => permissions.has(p);
  const [s, b, l, f] = await Promise.all([
    crm.rpc('dash_series', { p_centre: centreId, p_days: days }),
    crm.rpc('dash_breakdown', { p_centre: centreId, p_days: days }),
    crm.rpc('dash_lists', { p_centre: centreId }),
    crm.rpc('dash_feed', { p_centre: centreId, p_limit: 12 }),
  ]);
  const rows = (s.data ?? []) as DayRow[];
  const br = (b.data ?? { by_source: [], opd_by_doctor: [], adm_by_speciality: [], by_payer: [], funnel: { leads: 0, booked: 0, came: 0, advised: 0, admitted: 0 } }) as Breakdown;
  const lists = (l.data ?? { appointments: [], theatre: [], going_home: [], late: [] }) as Lists;
  const feed = (f.data ?? []) as { id: string; name: string; at: string; person_id: string | null; first_name: string | null }[];
  const note = `Last ${days} days`;
  const canOpen = has('person.view');
  const feedBox = <ActivityFeed items={feed} canOpen={canOpen} now={Date.now()} />;

  const layout: Record<DashKind, { charts: React.ReactNode; side: React.ReactNode }> = {
    manager: {
      charts: <>
        <TrendChart rows={rows} keys={['leads', 'opd', 'admitted']} title="Enquiries, OPD and admissions" note={note} />
        <div className="grid gap-4 md:grid-cols-2"><Funnel f={br.funnel} note={`Enquiries in the last ${days} days`} /><ShareBar title="Who pays for admissions" parts={br.by_payer} note={note} /></div>
        <div className="grid gap-4 md:grid-cols-2"><BarList title="Enquiries by source" parts={br.by_source} note={note} href={has('lead.view') ? '/leads' : undefined} /><BarList title="Admissions by speciality" parts={br.adm_by_speciality} note={note} href={has('bed.view') ? '/inpatients' : undefined} /></div>
        <TrendChart rows={rows} keys={['admitted', 'discharged', 'theatre']} title="Admissions, discharges and theatre" note={note} />
      </>,
      side: <>{feedBox}<TodayLists lists={lists} show={['late', 'theatre', 'going_home']} /></>,
    },
    callcentre: {
      charts: <>
        <TrendChart rows={rows} keys={['leads', 'appointments']} title="Enquiries and appointments" note={note} />
        <div className="grid gap-4 md:grid-cols-2"><BarList title="Enquiries by source" parts={br.by_source} note={note} href="/leads" /><Funnel f={br.funnel} note={`Enquiries in the last ${days} days`} /></div>
      </>,
      side: <>{feedBox}<TodayLists lists={lists} show={['appointments', 'late']} /></>,
    },
    frontdesk: {
      charts: <>
        <TrendChart rows={rows} keys={['appointments', 'opd']} title="Appointments and OPD visits" note={note} />
        <BarList title="OPD visits by doctor" parts={br.opd_by_doctor} note={note} href="/opd" />
      </>,
      side: <>{feedBox}<TodayLists lists={lists} show={['appointments', 'theatre']} /></>,
    },
    hospital: {
      charts: <>
        <TrendChart rows={rows} keys={['admitted', 'discharged', 'theatre']} title="Admissions, discharges and theatre" note={note} />
        <div className="grid gap-4 md:grid-cols-2"><ShareBar title="Who pays for admissions" parts={br.by_payer} note={note} /><BarList title="Admissions by speciality" parts={br.adm_by_speciality} note={note} href="/inpatients" /></div>
      </>,
      side: <>{feedBox}<TodayLists lists={lists} show={['going_home', 'theatre']} /></>,
    },
    doctor: {
      charts: <>
        <TrendChart rows={rows} keys={['opd', 'advised', 'theatre']} title="My OPD, admissions advised and theatre" note={note} />
        <ShareBar title="Who pays for my admissions" parts={br.by_payer} note={note} />
      </>,
      side: <>{feedBox}<TodayLists lists={lists} show={['appointments', 'theatre']} /></>,
    },
  };
  const { charts, side } = layout[kind];
  return (
    <section className="mb-8" aria-label="Dashboard">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-900">Trends</h2>
        <RangePicker days={days} base={base} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">{charts}</div>
        <div className="space-y-4">{side}</div>
      </div>
    </section>
  );
}
