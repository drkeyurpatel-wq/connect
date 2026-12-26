import { Download } from 'lucide-react';
import { notFound } from 'next/navigation';
import { Bar, Find, Pager } from '@/components/hq/List';
import { PeriodBar } from '@/components/hq/PeriodBar';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, SubHead, Table, type TCol } from '@/components/hq/Table';
import { btn, Chip, cx } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { todayIST } from '@/lib/appointments';
import { isBy, REACHED, stepOf, STEPS, type CampaignPatient, type CampaignPatients } from '@/lib/campaigns';
import { clock, dayMonth } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { place, plain, sexAge } from '@/lib/line';
import { addressOf, pageOf, textOf } from '@/lib/paged';
import { periodParts, readPeriod } from '@/lib/period';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

/** The patients behind one number of the campaigns: the same enquiries the number was counted from, each with how far it got. */
export default async function CampaignPatientsPage({ searchParams: s }: { searchParams: { step?: string; key?: string; by?: string; campaign?: string; days?: string; from?: string; to?: string; q?: string; page?: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('marketing.view') || !permissions.has('lead.view')) notFound();
  const today = todayIST(); const period = readPeriod(s, today); const parts = periodParts(period); const [step, , title] = stepOf(s.step); const key = s.key && /^[csph]:[0-9a-z-]{4,40}$/.test(s.key) ? s.key : null; const by = isBy(s.by) ? s.by : null; const one = s.campaign && /^[0-9a-f-]{36}$/.test(s.campaign) ? s.campaign : null; const q = textOf(s.q); const page = pageOf(s.page); const centre = role?.centre_id ?? getFilters().centre ?? null;
  const { data, error } = await createClient().schema('crm').rpc('campaign_patients', { p: { from: period.from, to: period.to, centre, campaign: one, key, by, step, q, page } }); const d = data as CampaignPatients | null; const keep = { campaign: one, key, by, step };
  const at = (extra: Record<string, string | number | null>) => addressOf('/marketing/leads', { ...keep, ...parts, q: q || null, ...extra });
  const cols: TCol<CampaignPatient>[] = [
    { key: 'who', label: 'Patient', w: 220, cell: (r) => <PatientCell name={plain(r.name)} h1={r.h1} age={sexAge(r.age, r.sex)} /> }, { key: 'what', label: 'Asked about', cell: (r) => (r.what ? <span className="line-clamp-2" data-keep-words title={r.what}>{r.what}</span> : null) },
    { key: 'reached', label: 'Got as far as', w: 190, cell: (r) => <><Chip tone={REACHED[r.reached]?.tone}>{REACHED[r.reached]?.label ?? r.reached}</Chip><span className="mt-0.5 block text-xs text-slate-600">{r.lost ? <><span>Closed</span>: <span>{r.lost}</span></> : r.coming ? <span>The visit is still ahead</span> : r.reached === 'silent' ? <><span data-keep-words>{r.tries}</span> <span>{r.tries === 1 ? 'call made' : 'calls made'}</span></> : r.reached_at ? <span data-keep-words>{dayMonth(r.reached_at)}</span> : null}</span></> }, ...(one || key?.startsWith('c:') ? [] : [{ key: 'from', label: 'Came from', w: 200, cell: (r: CampaignPatient) => (r.source ? <span data-keep-words>{r.source}</span> : null) }]),
    { key: 'with', label: 'With', w: 160, cell: (r) => (r.with ? <span data-keep-words>{plain(r.with)}</span> : r.lost || r.reached === 'admitted' ? null : <span className="font-semibold text-red-700">Nobody</span>) }, ...(centre ? [] : [{ key: 'place', label: 'Hospital', w: 120, cell: (r: CampaignPatient) => <span data-keep-words>{place(r.place)}</span> }]),
    { key: 'at', label: 'Asked on', w: 140, right: true, cell: (r) => <span data-keep-words>{dayMonth(r.at)}, {clock(r.at)}</span> },
  ];
  return (
    <div>
      <SubHead back={one ? d?.campaign ?? 'Campaign' : 'Campaigns'} backTo={one ? addressOf(`/marketing/${one}`, parts) : addressOf('/marketing', { by: by === 'campaign' ? null : by, ...parts })} title={title} note={<span data-keep-words>{[d?.name, d ? `${d.found.toLocaleString('en-IN')} ${d.found === 1 ? 'patient' : 'patients'}` : null, `${dayMonth(period.from)} – ${dayMonth(period.to)}`].filter(Boolean).join(', ')}</span>}>
        <PeriodBar path="/marketing/leads" period={period} today={today} keep={{ ...keep, q: q || null }} />
        {permissions.has('export.bulk') ? <a href={addressOf('/marketing/leads/export', { ...keep, ...parts, q: q || null })} className={cx(btn(), 'h-11 md:h-8')}><Download className="h-3.5 w-3.5" aria-hidden /><span>Download</span></a> : null}
      </SubHead>
      <Bar><Seg label="How far" current={step} items={STEPS.map(([k, label]) => ({ key: k, label, href: at({ step: k }) }))} /><Find path="/marketing/leads" q={q} label="Name, number or words" keep={{ ...keep, ...parts }} /></Bar>
      {error || !d ? <div className="mt-3"><Failed /></div> : <><Table cols={cols} rows={d.rows} href={(r) => `/leads/${r.id}`} none={q ? 'Nobody fits this search.' : 'Nobody in these days.'} /><Pager page={d.page} size={d.size} total={d.found} to={(p) => at({ page: p > 1 ? p : null })} /></>}
    </div>
  );
}
