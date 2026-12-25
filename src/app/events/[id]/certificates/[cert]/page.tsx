import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST } from '@/lib/format';
import { PrintButton } from '@/components/shared/PrintButton';

type Cert = { id: string; centre_id: string; registration_id: string | null; certificate_number: string; recipient_name: string; role_label: string | null; cme_hours: number | null; issued_at: string | null };
type Ev = { id: string; name: string; start_date: string | null; end_date: string | null; venue_name: string | null; venue_city: string | null; organiser_name: string | null; settings: { certificate_signatories?: Record<string, string> } | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const title = (key: string) => key.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());

/** One certificate, laid out for an A4 sheet on its side. */
export default async function CertificatePage({ params }: { params: { id: string; cert: string } }) {
  await requireStaff();
  if (!uuid.test(params.cert) || !uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const [{ data: c }, { data: e }] = await Promise.all([
    crm.from('programme_certificate').select('id, centre_id, registration_id, certificate_number, recipient_name, role_label, cme_hours, issued_at').eq('id', params.cert).eq('programme_id', params.id).is('deleted_at', null).maybeSingle(),
    crm.from('programme').select('id, name, start_date, end_date, venue_name, venue_city, organiser_name, settings').eq('id', params.id).maybeSingle(),
  ]);
  const cert = c as Cert | null; const ev = e as Ev | null;
  if (!cert || !ev) notFound();
  await crm.rpc('log_read', { p_table: 'programme_certificate', p_row_id: cert.id, p_person_id: null, p_centre_id: cert.centre_id });
  const named = Object.entries(ev.settings?.certificate_signatories ?? {}).filter(([, v]) => typeof v === 'string' && v.trim() && !/tbd/i.test(v));
  const signers = named.length > 0 ? named.map(([k, v]) => ({ name: v, role: title(k) })) : [{ name: ev.organiser_name ?? '', role: 'Organiser' }];
  const days = ev.start_date ? (ev.end_date && ev.end_date !== ev.start_date ? `${formatDateIST(ev.start_date)} to ${formatDateIST(ev.end_date)}` : formatDateIST(ev.start_date)) : '';
  const place = [ev.venue_name, ev.venue_city].filter(Boolean).join(', ');

  return (
    <main className="mx-auto max-w-5xl p-4 print:max-w-none print:p-0">
      <style>{'@media print { @page { size: A4 landscape; margin: 10mm; } }'}</style>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href={`/events/${ev.id}/certificates`} className="text-sm font-medium text-brand">‹ Certificates</Link>
        <span className="ml-auto"><PrintButton label="Print this certificate" /></span>
      </div>
      <article className="mt-4 border-4 border-double border-brand bg-white p-6 text-center sm:p-12 print:mt-0 print:min-h-[180mm]">
        <p className="text-sm font-semibold uppercase tracking-widest text-brand">Health1 Hospitals</p>
        <h1 className="mt-4 text-2xl font-bold sm:text-4xl">Certificate of Participation</h1>
        <p className="mt-6 text-base text-slate-700">This is to certify that</p>
        <p className="mt-3 break-words text-3xl font-bold sm:text-5xl">{cert.recipient_name}</p>
        <p className="mx-auto mt-5 max-w-2xl text-base text-slate-800">
          took part{cert.role_label ? ` as ${/^[aeiou]/i.test(cert.role_label) ? 'an' : 'a'} ${cert.role_label.toLowerCase()}` : ''} in <span className="font-semibold">{ev.name}</span>
          {days ? `, held on ${days}` : ''}{place ? ` at ${place}` : ''}.
        </p>
        {cert.cme_hours ? <p className="mt-3 text-base font-semibold">{cert.cme_hours} CME credit hours</p> : null}
        <div className="mt-12 flex flex-wrap justify-around gap-8">
          {signers.map((s) => (
            <div key={s.role} className="min-w-40">
              <div className="mx-auto h-10 w-40 border-b border-slate-500" />
              <p className="mt-1 text-sm font-semibold">{s.name}</p>
              <p className="text-xs text-slate-600">{s.role}</p>
            </div>
          ))}
        </div>
        <p className="mt-8 text-xs text-slate-500">Certificate no. {cert.certificate_number}{cert.issued_at ? ` · issued ${formatDateIST(cert.issued_at)}` : ''}</p>
      </article>
    </main>
  );
}
