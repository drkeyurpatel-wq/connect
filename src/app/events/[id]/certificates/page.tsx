import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { IssueForm } from './IssueForm';

type Cert = { id: string; certificate_number: string; recipient_name: string; role_label: string | null; cme_hours: number | null; status: string; issued_at: string | null };
const PAGE = 50;

/** Certificates of an event: issue them to the delegates who came, then open and print each one. */
export default async function CertificatesPage({ params, searchParams }: { params: { id: string }; searchParams: { q?: string; page?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  const { data: evRow } = await crm.from('programme_summary').select('id, centre_id, name, attended').eq('id', params.id).maybeSingle();
  const ev = evRow as { id: string; centre_id: string; name: string; attended: number } | null;
  if (!ev) notFound();
  const can = permissions.has('programme.manage');
  const q = (searchParams.q ?? '').trim().slice(0, 60);
  const page = Math.max(1, Number(searchParams.page) || 1);
  let query = crm.from('programme_certificate').select('id, certificate_number, recipient_name, role_label, cme_hours, status, issued_at', { count: 'exact' })
    .eq('programme_id', ev.id).is('deleted_at', null).order('certificate_number').range((page - 1) * PAGE, page * PAGE - 1);
  if (q) query = query.ilike('recipient_name', `%${q.replace(/[%_,()]/g, ' ')}%`);
  const [res, { data: due }] = await Promise.all([query, crm.rpc('programme_certificates_due', { p_programme: ev.id })]);
  const certs = (res.data ?? []) as Cert[];
  const total = res.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const waiting = Number(due ?? 0);

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/events/${ev.id}`} className="text-sm font-medium text-brand">‹ {ev.name}</Link>
      <h1 className="mt-2 text-xl font-semibold">Certificates</h1>
      {can ? (
        <section className="mt-3 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold">Issue certificates</h2>
          <p className="mt-1 text-sm text-slate-700">
            {waiting === 0 ? 'Every registered delegate who was checked in at the gate already has a certificate.'
              : `${waiting} registered ${waiting === 1 ? 'delegate was' : 'delegates were'} checked in at the gate and ${waiting === 1 ? 'has' : 'have'} no certificate yet.`} Nobody gets two.
          </p>
          <div className="mt-3"><IssueForm eventId={ev.id} due={waiting} /></div>
        </section>
      ) : null}
      <form className="mt-4 flex items-end gap-2">
        <label className="block min-w-0 flex-1"><span className="mb-1 block text-sm font-medium">Find by name</span><input name="q" defaultValue={q} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base" /></label>
        <button type="submit" className="h-11 rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold">Show</button>
      </form>
      <p className="mt-3 text-sm text-slate-700">{total} issued{pages > 1 ? ` · page ${page} of ${pages}` : ''}</p>
      {certs.length === 0 ? <p className="mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{q ? 'No certificate matches.' : 'No certificates have been issued for this event.'}</p> : (
        <ul className="mt-2 space-y-2">
          {certs.map((c) => (
            <li key={c.id}>
              <Link href={`/events/${ev.id}/certificates/${c.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 hover:border-brand">
                <span className="block break-words text-base font-medium">{c.recipient_name}</span>
                <span className="block text-sm text-slate-700">No. {c.certificate_number}{c.role_label ? ` · ${c.role_label}` : ''}{c.cme_hours ? ` · ${c.cme_hours} CME hours` : ''}{c.issued_at ? ` · ${formatDateIST(c.issued_at)}` : ''}</span>
                <span className="mt-1 block text-sm font-medium text-brand">Open to print</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 ? (
        <div className="mt-4 flex gap-2">
          {page > 1 ? <Link href={`/events/${ev.id}/certificates?${new URLSearchParams({ ...(q ? { q } : {}), page: String(page - 1) })}`} className="flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">‹ Earlier page</Link> : null}
          {page < pages ? <Link href={`/events/${ev.id}/certificates?${new URLSearchParams({ ...(q ? { q } : {}), page: String(page + 1) })}`} className="flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Next page ›</Link> : null}
        </div>
      ) : null}
    </StaffShell>
  );
}
