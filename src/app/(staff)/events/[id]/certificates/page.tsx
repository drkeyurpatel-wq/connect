import { notFound } from 'next/navigation';
import { Find, Pager } from '@/components/hq/List';
import { SubHead, Table } from '@/components/hq/Table';
import { Panel, PanelHead } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { dayMonth } from '@/lib/due';
import { addressOf, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { IssueForm } from './IssueForm';

type Cert = { id: string; certificate_number: string; recipient_name: string; role_label: string | null; cme_hours: number | null; status: string; issued_at: string | null };
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Certificates of an event: issue them to the delegates who came, then open and print each one. */
export default async function CertificatesPage({ params, searchParams }: { params: { id: string }; searchParams: { q?: string; page?: string } }) {
  const { permissions } = await requireStaff(); if (!ID.test(params.id)) notFound(); const crm = createClient().schema('crm'); const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page); const path = `/events/${params.id}/certificates`;
  let list = crm.from('programme_certificate').select('id, certificate_number, recipient_name, role_label, cme_hours, status, issued_at', { count: 'exact' }).eq('programme_id', params.id).is('deleted_at', null).order('certificate_number').order('id').range(from, to);
  if (q) list = list.ilike('recipient_name', `%${q.replace(/[%_,()]/g, ' ')}%`);
  const [{ data: evRow }, res, { data: due }] = await Promise.all([crm.from('programme_summary').select('id, name').eq('id', params.id).maybeSingle(), list, crm.rpc('programme_certificates_due', { p_programme: params.id })]);
  const ev = evRow as { id: string; name: string } | null; if (!ev) notFound();
  const rows = (res.data ?? []) as Cert[]; const run = permissions.has('programme.manage'); const failed = Boolean(res.error) && res.error?.code !== 'PGRST103';
  return (
    <>
      <SubHead back={ev.name} backTo={`/events/${ev.id}`} title="Certificates" note={<><span data-keep-words>{(res.count ?? 0).toLocaleString('en-IN')}</span> <span>{q ? 'found' : 'issued'}</span></>} />
      <div className={run ? 'mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]' : 'mt-3'}>
        <div className="min-w-0 max-lg:order-2">
          <div className="mb-2 flex"><Find path={path} q={q} label="Name on the certificate" /></div>
          {failed ? <Failed /> : (
            <Table rows={rows} href={(c) => `${path}/${c.id}`} none={q ? 'No certificate with this name.' : 'No certificates have been issued for this event.'} cols={[
              { key: 'name', label: 'Name', cell: (c) => <span className="font-semibold" data-keep-words>{c.recipient_name}</span> }, { key: 'no', label: 'Number', w: 170, cell: (c) => <span className="tabular-nums" data-keep-words>{c.certificate_number}</span> },
              { key: 'as', label: 'As', w: 160, cell: (c) => (c.role_label ? <span data-keep-words>{c.role_label}</span> : null) }, { key: 'cme', label: 'CME hours', w: 100, right: true, cell: (c) => (c.cme_hours ? <span data-keep-words>{c.cme_hours}</span> : null) },
              { key: 'on', label: 'Issued', w: 110, cell: (c) => (c.issued_at ? <span data-keep-words>{dayMonth(c.issued_at)}</span> : null) }]} />)}
          <Pager page={page} size={SIZE} total={res.count ?? 0} to={(p) => addressOf(path, { q, page: p })} />
        </div>
        {run ? <aside><Panel><PanelHead title="Issue certificates" /><IssueForm eventId={ev.id} due={Number(due ?? 0)} /></Panel></aside> : null}
      </div>
    </>
  );
}
