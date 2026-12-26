import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Facts, Pager } from '@/components/hq/List';
import { PatientCell, SubHead, Table } from '@/components/hq/Table';
import { btn, Chip, Panel, PanelHead } from '@/components/hq/ui';
import { phoneText } from '@/lib/answers';
import { dayMonth, dayYear, todayHere } from '@/lib/due';
import { maskMobile } from '@/lib/format';
import { place, plain } from '@/lib/line';
import { ACCOUNT_KIND } from '@/lib/network';
import { addressOf, pageOf, rowsOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { ContractForm, CorporateLeadForm } from '../../NetForms';

type A = { id: string; centre_name: string; kind: string; name: string; contact_name: string | null; contact_mobile: string | null; contact_email: string | null; employee_count: number | null; credit_days: number | null; owner_name: string | null; notes: string | null; active: boolean; contract_ends_on: string | null; contract_ended: boolean; contract_ending_soon: boolean; leads: number; admissions: number };
type Contract = { id: string; title: string; starts_on: string; ends_on: string; tariff_note: string | null };
type Lead = { id: string; full_name: string; health1_id: string; stage_name: string; created_at: string; is_training: boolean };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const SIZE = 25;

/** One company: its contact, its contracts with their dates, and the enquiries that came through it. */
export default async function AccountPage({ params, searchParams }: { params: { id: string }; searchParams: { page?: string } }) {
  const { permissions } = await requireStaff();
  if (!uuid.test(params.id) || (!permissions.has('network.view') && !permissions.has('network.manage'))) notFound();
  const crm = createClient().schema('crm'); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page, SIZE);
  const { data } = await crm.from('corporate_live').select('id, centre_name, kind, name, contact_name, contact_mobile, contact_email, employee_count, credit_days, owner_name, notes, active, contract_ends_on, contract_ended, contract_ending_soon, leads, admissions').eq('id', params.id).maybeSingle();
  const a = data as A | null; if (!a) notFound();
  const [k, l] = await Promise.all([
    crm.from('corporate_contract').select('id, title, starts_on, ends_on, tariff_note').eq('corporate_account_id', a.id).is('deleted_at', null).order('ends_on', { ascending: false }),
    crm.from('lead').select('id', { count: 'exact' }).eq('corporate_account_id', a.id).is('deleted_at', null).order('created_at', { ascending: false }).order('id').range(from, to),
  ]);
  const contracts = (k.data ?? []) as Contract[]; const ids = ((l.data ?? []) as { id: string }[]).map((x) => x.id);
  const { data: ll } = ids.length ? await crm.from('lead_live').select('id, full_name, health1_id, stage_name, created_at, is_training').in('id', ids).order('created_at', { ascending: false }) : { data: [] };
  const can = permissions.has('network.manage'); const today = todayHere();
  return (
    <div>
      <SubHead back="Companies" backTo="/network?tab=accounts" title={plain(a.name)} note={<span>{ACCOUNT_KIND[a.kind] ?? a.kind}</span>}>
        {a.active ? null : <Chip>Not active</Chip>}{can ? <Link href={`/network/accounts/${a.id}/edit`} className={btn()}>Change details</Link> : null}
      </SubHead>
      <Facts items={[
        { label: 'Contract until', value: a.contract_ends_on ? dayMonth(a.contract_ends_on) : '–', tone: a.contract_ended ? 'bad' : a.contract_ending_soon ? 'warn' : undefined, note: a.contract_ended ? 'ended' : a.contract_ending_soon ? 'ends soon' : undefined },
        { label: 'Enquiries', value: a.leads.toLocaleString('en-IN') }, { label: 'Admitted', value: a.admissions.toLocaleString('en-IN') },
        { label: 'Employees', value: a.employee_count === null ? '–' : a.employee_count.toLocaleString('en-IN') }, { label: 'Credit', value: a.credit_days === null ? '–' : a.credit_days, note: 'days' },
      ]} />
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3">
          <section>
            <h2 className="text-head font-semibold"><span>Enquiries through this company</span> <span className="font-normal text-slate-500" data-keep-words>{(l.count ?? 0).toLocaleString('en-IN')}</span></h2>
            <Table rows={(ll ?? []) as Lead[]} href={(x) => `/leads/${x.id}`} none="No enquiry recorded yet." cols={[
              { key: 'p', label: 'Patient', cell: (x) => <span><PatientCell name={x.full_name} h1={x.health1_id} />{x.is_training ? <Chip>Practice</Chip> : null}</span> },
              { key: 's', label: 'Where it stands', cell: (x) => x.stage_name }, { key: 'd', label: 'Came', right: true, cell: (x) => <span data-keep-words>{dayMonth(x.created_at)}</span> },
            ]} />
            <Pager page={page} size={SIZE} total={l.count ?? 0} to={(p) => addressOf(`/network/accounts/${a.id}`, { page: p })} />
          </section>
          {can ? <Panel><PanelHead title="Add an enquiry from this company" /><div className="p-3"><CorporateLeadForm accountId={a.id} /></div></Panel> : null}
        </div>
        <aside className="space-y-3">
          <Panel><PanelHead title="Contact" /><dl className="space-y-1 p-3 text-grid">{([['Name', a.contact_name], ['Mobile', a.contact_mobile ? (permissions.has('contact.view') ? <a href={`tel:${a.contact_mobile}`} className="font-medium text-teal-800 hover:underline">{phoneText(a.contact_mobile)}</a> : maskMobile(a.contact_mobile)) : null], ['Email', a.contact_email], ['Hospital', place(a.centre_name)], ['With', plain(a.owner_name)]] as [string, React.ReactNode][]).filter(([, x]) => x).map(([key, x]) => <div key={key} className="flex gap-3"><dt className="w-20 shrink-0 text-slate-600">{key}</dt><dd className="min-w-0 break-words" data-keep-words>{x}</dd></div>)}</dl>{a.notes ? <p className="whitespace-pre-line border-t border-line p-3 text-grid" data-keep-words>{a.notes}</p> : null}</Panel>
          <Panel><PanelHead title="Contracts" />{contracts.length === 0 ? <p className="p-3 text-grid text-slate-600">No contract entered yet.</p> : <ul className="divide-y divide-line text-grid">{contracts.map((c) => <li key={c.id} className="px-3 py-2"><b className="block break-words font-semibold" data-keep-words>{c.title}</b><span className={c.ends_on < today ? 'text-red-700' : ''}><span data-keep-words>{dayYear(c.starts_on)} – {dayYear(c.ends_on)}</span>{c.ends_on < today ? <>, <span>ended</span></> : null}</span>{c.tariff_note ? <span className="block text-xs text-slate-600" data-keep-words>{c.tariff_note}</span> : null}</li>)}</ul>}
            {can ? <div className="border-t border-line p-3"><ContractForm accountId={a.id} /></div> : null}</Panel>
        </aside>
      </div>
    </div>
  );
}
