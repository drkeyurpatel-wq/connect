import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { flagText } from '@/lib/camp';
import { Facts, Find, Pager } from '@/components/hq/List';
import { PatientCell, SubHead, Table } from '@/components/hq/Table';
import { btn, Chip, cx, Panel, PanelHead } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { clock, dayMonth } from '@/lib/due';
import { place, plain } from '@/lib/line';
import { addressOf, anyHas, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { ScreenForm } from '../ScreenForm';

type Row = { id: string; person_id: string; full_name: string; health1_id: string; bp_systolic: number | null; bp_diastolic: number | null; sugar_mg_dl: number | null;
  bmi: number | null; spo2: number | null; complaint: string | null; refer_speciality_name: string | null; flags: string[]; needs_doctor: boolean; screened_at: string;
  came_to_opd: boolean; admitted: boolean; lead_id: string | null };
type Summary = { screened: number; needs_doctor: number; high_bp: number; high_sugar: number; obesity: number; low_oxygen: number; referred: number; came_to_opd: number; admitted: number };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One camp: screen people, and see what the camp found and how many came to the hospital afterwards. */
export default async function CampPage({ params, searchParams }: { params: { id: string }; searchParams: { show?: string; q?: string; page?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!uuid.test(params.id) || (!permissions.has('camp.screen') && !permissions.has('marketing.view'))) notFound();
  const crm = createClient().schema('crm'); const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page); const show = searchParams.show === 'flagged' || searchParams.show === 'opd' || searchParams.show === 'admitted' ? searchParams.show : '';
  const { data: c } = await crm.from('campaign').select('id, name, kind, centre_id, centre:centre_id(name)').eq('id', params.id).is('deleted_at', null).maybeSingle();
  const camp = c as unknown as { id: string; name: string; kind: string; centre_id: string; centre: { name: string } | null } | null;
  if (!camp || camp.kind !== 'camp') notFound();
  let list = crm.from('camp_screening_live').select('id, person_id, full_name, health1_id, bp_systolic, bp_diastolic, sugar_mg_dl, bmi, spo2, complaint, refer_speciality_name, flags, needs_doctor, screened_at, came_to_opd, admitted, lead_id', { count: 'exact' })
    .eq('campaign_id', camp.id).order('screened_at', { ascending: false }).order('id').range(from, to);
  if (show === 'flagged') list = list.eq('needs_doctor', true); if (show === 'opd') list = list.eq('came_to_opd', true); if (show === 'admitted') list = list.eq('admitted', true); if (q) list = list.or(anyHas(['full_name', 'health1_id'], q));
  const [sum, found, specs] = await Promise.all([crm.rpc('camp_summary', { p_campaign: camp.id }), list, crm.from('speciality').select('id, name').eq('active', true).is('deleted_at', null).order('name'), crm.rpc('log_read', { p_table: 'camp_screening', p_row_id: null, p_person_id: null, p_centre_id: camp.centre_id })]);
  const s = (sum.data ?? {}) as Partial<Summary>; const rows = (found.data ?? []) as Row[]; const at = (x: { show?: string; page?: number }) => addressOf(`/camps/${camp.id}`, { show: x.show ?? show, q: x.show === undefined ? q : null, page: x.page }); const n = (v: number | undefined) => (v ?? 0).toLocaleString('en-IN'); // Only the staff of the hospital that runs the camp screen there.
  const screen = permissions.has('camp.screen') && (!role?.centre_id || role.centre_id === camp.centre_id);

  return (
    <div>
      <SubHead back="Health camps" backTo="/camps" title={plain(camp.name)} note={<span data-keep-words>{place(camp.centre?.name)}</span>}>
        {permissions.has('marketing.view') ? <Link href={`/marketing/${camp.id}`} className={btn()}>Campaign, QR code and spend</Link> : null}
      </SubHead>
      <Facts items={[
        { label: 'Screened', value: n(s.screened), href: at({ show: '' }), on: !show }, { label: 'To see a doctor', value: n(s.needs_doctor), tone: (s.needs_doctor ?? 0) > 0 ? 'warn' : undefined, href: at({ show: 'flagged' }), on: show === 'flagged' },
        { label: 'Came to OPD', value: n(s.came_to_opd), href: at({ show: 'opd' }), on: show === 'opd' }, { label: 'Admitted', value: n(s.admitted), href: at({ show: 'admitted' }), on: show === 'admitted' }, { label: 'High BP', value: n(s.high_bp) }, { label: 'High sugar', value: n(s.high_sugar) },
      ]} />
      <div className={cx('mt-3 grid items-start gap-3', screen && 'lg:grid-cols-[22rem_minmax(0,1fr)]')}>
        {screen ? <Panel><PanelHead title="Screen a person" /><div className="p-3"><ScreenForm campaignId={camp.id} specialities={(specs.data ?? []) as { id: string; name: string }[]} /></div></Panel> : null}
        <section className="min-w-0">
          <Find path={`/camps/${camp.id}`} q={q} label="Name or Health1 ID" keep={{ show }} />
          {found.error && page === 0 ? <Failed /> : (
            <Table rows={rows} href={(r) => `/people/${r.person_id}`} none={q || show ? 'Nobody fits.' : 'Nobody was screened yet.'} cols={[
              { key: 'p', label: 'Person', cell: (r) => <PatientCell name={r.full_name} h1={r.health1_id} /> },
              { key: 'r', label: 'Readings', cell: (r) => { const x: [string, string][] = [...(r.bp_systolic ? [['BP', `${r.bp_systolic}/${r.bp_diastolic}`] as [string, string]] : []), ...(r.sugar_mg_dl ? [['Sugar', `${r.sugar_mg_dl}`] as [string, string]] : []), ...(r.bmi ? [['BMI', `${r.bmi}`] as [string, string]] : []), ...(r.spo2 ? [['Oxygen', `${r.spo2}%`] as [string, string]] : [])]; return x.length === 0 ? '–' : <span className="flex flex-wrap gap-x-3">{x.map(([k, v]) => <span key={k} className="whitespace-nowrap"><span className="text-slate-500">{k}</span> <span data-keep-words>{v}</span></span>)}</span>; } },
              { key: 'f', label: 'Found', cell: (r) => (r.flags.length > 0 || r.refer_speciality_name ? <span className="text-amber-800">{r.flags.map((f) => <span key={f} className="block">{flagText(f)}</span>)}{r.refer_speciality_name ? <span className="block"><span>Should see</span>: <span>{r.refer_speciality_name}</span></span> : null}</span> : <span className="text-slate-500">Nothing unusual</span>) },
              { key: 'n', label: 'Since then', cell: (r) => (r.admitted ? <Chip tone="good">Admitted</Chip> : r.came_to_opd ? <Chip tone="good">Came to OPD</Chip> : r.lead_id ? <span>With the call centre</span> : <span className="text-slate-500">–</span>) },
              { key: 't', label: 'Screened', right: true, cell: (r) => <span data-keep-words>{clock(r.screened_at)}<span className="block text-xs text-slate-500">{dayMonth(r.screened_at)}</span></span> },
            ]} />)}
          <Pager page={page} size={SIZE} total={found.count ?? 0} to={(p) => at({ page: p })} />
        </section>
      </div>
    </div>
  );
}
