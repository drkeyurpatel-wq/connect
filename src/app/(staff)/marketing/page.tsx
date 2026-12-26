import { ChevronRight, Plus } from 'lucide-react';
import { notFound } from 'next/navigation';
import { PatientRoad } from '@/components/hq/Campaign';
import { MoveMark } from '@/components/hq/Cockpit';
import { Facts, ListHead, type Fact } from '@/components/hq/List';
import { NumTable } from '@/components/hq/NumTable';
import { PeriodBar } from '@/components/hq/PeriodBar';
import { Seg } from '@/components/hq/Seg';
import { btn, cx, Panel, PanelHead } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import Link from '@/components/shared/Link';
import { todayIST } from '@/lib/appointments';
import { back, BY, each, fairBefore, isBy, standsOut, type CampaignData, type CampaignRow } from '@/lib/campaigns';
import { show, type Kind } from '@/lib/cockpit';
import { getFilters } from '@/lib/filters';
import { formatRupeesShort } from '@/lib/format';
import { place } from '@/lib/line';
import { partOf, sumBy, type NumCol } from '@/lib/num-table';
import { addressOf } from '@/lib/paged';
import { periodParts, readPeriod } from '@/lib/period';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Alert = { campaign_id: string; campaign_name: string; alert: string; spend_paise: number; budget_paise: number | null };
const ALERT: Record<string, (a: Alert) => [string, string]> = {
  over_budget: (a) => [`${formatRupeesShort(Number(a.spend_paise))} spent, the budget was ${formatRupeesShort(Number(a.budget_paise))}`, 'Stop it, or write down a new budget.'],
  near_budget: (a) => [`${formatRupeesShort(Number(a.spend_paise))} of ${formatRupeesShort(Number(a.budget_paise))} is spent`, 'Decide now whether it goes on.'],
  no_leads_48h: () => ['No enquiry in the last two days', 'Check that the ad runs and that its link works.'],
};

/** Campaigns from the click to the admission: what each brought in, what one patient cost, and what a marketing head should look at first. */
export default async function CampaignsPage({ searchParams: s }: { searchParams: { by?: string; days?: string; from?: string; to?: string; sort?: string; up?: string; all?: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('marketing.view')) notFound();
  const today = todayIST(); const period = readPeriod(s, today); const parts = periodParts(period); const centre = role?.centre_id ?? getFilters().centre ?? null; const by = isBy(s.by) && !(s.by === 'hospital' && centre) ? s.by : 'campaign'; const crm = createClient().schema('crm');
  const ask = (what: string) => crm.rpc('campaigns', { p: { from: period.from, to: period.to, centre, by: what } });
  // What stands out is always said about the campaigns, whatever the table below compares.
  const [got, same, warn] = await Promise.all([ask(by), by === 'campaign' ? null : ask('campaign'), crm.rpc('marketing_alerts', { p_centre: centre })]);
  const d = got.data as CampaignData | null; const ads = by === 'campaign' ? d?.rows ?? [] : (same?.data as CampaignData | null)?.rows ?? []; const alerts = (warn.data ?? []) as Alert[]; const names = permissions.has('lead.view');
  const here = (extra: Record<string, string | null | false> = {}) => addressOf('/marketing', { by: by === 'campaign' ? null : by, ...parts, ...extra }); const list = (step: string, r?: CampaignRow) => (names ? addressOf('/marketing/leads', { step, key: r?.key, by, ...parts }) : null);
  const head = (
    <ListHead title="Campaigns">
      <PeriodBar path="/marketing" period={period} today={today} keep={{ by: by === 'campaign' ? null : by }} />
      <Link href="/marketing/pages" className={cx(btn('quiet'), 'h-11 md:h-8')}>Landing pages</Link><Link href="/camps" className={cx(btn('quiet'), 'h-11 md:h-8')}>Camps</Link><Link href="/marketing/reviews" className={cx(btn('quiet'), 'h-11 md:h-8')}>Reviews</Link>
      {permissions.has('marketing.manage') ? <Link href="/marketing/new" className={cx(btn('main'), 'h-11 md:h-8')}><Plus className="h-4 w-4" aria-hidden /><span>New campaign</span></Link> : null}
    </ListHead>);
  if (got.error || !d) return <div>{head}<div className="mt-3"><Failed /></div></div>;
  const a = d.all.now; const b = fairBefore(a, d.all.before); const rows = d.rows; const up = s.up === '1';
  const fact = (label: string, kind: Kind, good: boolean | undefined, now: number | null | undefined, was: number | null | undefined, more: Partial<Fact> = {}): Fact => ({ label, value: <span className="flex items-baseline gap-2"><span data-keep-words>{show(kind, now)}</span><MoveMark m={{ kind, up: good }} now={now ?? null} before={was ?? null} /></span>, ...more });
  const share = (t: typeof a, k: 'spoken' | 'came') => (t ? partOf(t[k] ?? 0, t.leads ?? 0) : null); const to = (step: string) => list(step) ?? undefined;
  const facts: Fact[] = [
    fact('Enquiries', 'n', true, a?.leads ?? 0, b?.leads, { href: to('leads') }), fact('Spoken to', 'percent', true, share(a, 'spoken'), share(b, 'spoken'), { note: <><span data-keep-words>{((a?.leads ?? 0) - (a?.spoken ?? 0)).toLocaleString('en-IN')}</span> <span>never reached</span></>, href: to('silent') }),
    fact('Came to the OPD', 'percent', true, share(a, 'came'), share(b, 'came'), { note: <span data-keep-words>{(a?.came ?? 0).toLocaleString('en-IN')}</span>, href: to('came') }), fact('Admitted', 'n', true, a?.admitted ?? 0, b?.admitted, { note: d.money && a?.value ? <><span data-keep-words>{formatRupeesShort(a.value)}</span> <span>in estimates</span></> : undefined, href: to('admitted') }),
    fact('Spent', 'rupees', undefined, a?.spend ?? 0, b?.spend, { note: 'as written down' }), fact('One enquiry costs', 'rupees', false, each(a?.spend, a?.paid_leads), each(b?.spend, b?.paid_leads), { note: 'of paid campaigns' }), fact('One admission costs', 'rupees', false, each(a?.spend, a?.paid_admitted), each(b?.spend, b?.paid_admitted), { note: 'of paid campaigns' }),
  ];
  const n = (key: 'leads' | 'spoken' | 'booked' | 'came' | 'advised' | 'admitted', label: string, more: Partial<NumCol<CampaignRow>> = {}): NumCol<CampaignRow> => ({ key, label, group: 'Patients', v: (r) => r[key], href: (r) => list(key, r), ...more });
  const pct = (key: 'spoken' | 'came', label: string, help: string, bad?: (r: CampaignRow) => boolean): NumCol<CampaignRow> => ({ key, label, group: 'Patients', kind: 'percent', help, v: (r) => partOf(r[key], r.leads), sub: (r) => (r[key] ? r[key].toLocaleString('en-IN') : null), href: (r) => list(key, r), total: (x) => partOf(sumBy(x, (r) => r[key]), sumBy(x, (r) => r.leads)), bad });
  const cost = (key: 'paid_leads' | 'paid_admitted', label: string, help: string): NumCol<CampaignRow> => ({ key, label, group: 'Money', kind: 'rupees', help, v: (r) => each(r.spend, r[key]), total: (x) => each(sumBy(x, (r) => r.spend), sumBy(x, (r) => r[key])) });
  const usual = each(a?.spend, a?.paid_admitted); const cols: NumCol<CampaignRow>[] = [
    { key: 'name', label: BY.find(([k]) => k === by)![1], v: (r) => (by === 'hospital' ? place(r.name) : r.name), sub: (r) => [r.sub, r.place ? place(r.place) : null].filter(Boolean).join(', ') || null, href: (r) => (r.key.startsWith('c:') ? `/marketing/${r.key.slice(2)}` : null) },
    ...(rows.some((r) => r.opened) ? [{ key: 'opened', label: 'Opened', group: 'Patients', desk: true, help: 'How often the link or the QR code was opened', v: (r: CampaignRow) => r.opened }] : []),
    n('leads', 'Enquiries', { bar: true }), pct('spoken', 'Spoken to', 'Reached by phone, of all enquiries', (r) => r.leads >= 20 && (partOf(r.spoken, r.leads) ?? 100) < 70), pct('came', 'Came', 'Came to the OPD, of all enquiries'), n('advised', 'Advised', { help: 'Surgery or admission advised' }), n('admitted', 'Admitted'),
    ...(by === 'speciality' ? [] : [{ key: 'spend', label: 'Spent', group: 'Money', kind: 'rupees' as const, v: (r: CampaignRow) => r.spend }, cost('paid_leads', 'One enquiry', 'Money spent for one enquiry of the campaigns that cost money'), { ...cost('paid_admitted', 'One admission', 'Money spent for one admission of the campaigns that cost money'), bad: (r: CampaignRow) => usual !== null && (each(r.spend, r.paid_admitted) ?? 0) >= usual * 2 }]),
    ...(d.money ? [{ key: 'value', label: 'Estimates', group: 'Money', kind: 'rupees' as const, help: 'Estimates of those admitted, not bills', v: (r: CampaignRow) => r.value }] : []),
    ...(d.money && by !== 'speciality' ? [{ key: 'back', label: 'For ₹1', group: 'Money', help: 'Estimates of those admitted for each rupee spent', v: (r: CampaignRow) => { const v = back(r.paid_value, r.spend); return v === null ? null : `₹${v.toLocaleString('en-IN')}`; }, total: () => null }] : []),
  ];
  const found = [...standsOut(ads), ...alerts.map((x) => { const [says, why] = (ALERT[x.alert] ?? ALERT.no_leads_48h)(x); return { key: `c:${x.campaign_id}`, name: x.campaign_name, good: false, says, why, step: '', weight: 0 }; })].filter((f, i, all) => all.findIndex((o) => o.key === f.key && o.says === f.says) === i).slice(0, 7);
  return (
    <div>
      {head}
      <Facts items={facts} />
      <div className={cx('mt-3 grid items-stretch gap-3', found.length > 0 && 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]')}>
        {found.length > 0 ? (
          <Panel className="overflow-hidden"><PanelHead title="What stands out" note="By rules, from your own numbers" />
            <ul className="divide-y divide-line">{found.map((f) => <li key={f.key + f.says}><Link href={f.step && names ? addressOf('/marketing/leads', { step: f.step, key: f.key, by: 'campaign', ...parts }) : f.key.startsWith('c:') ? `/marketing/${f.key.slice(2)}` : here()} className="flex items-start gap-2 px-3 py-2 hover:bg-slate-50">
              <span className={cx('mt-[5px] h-2 w-2 shrink-0 rounded-full', f.good ? 'bg-emerald-600' : 'bg-amber-500')} aria-hidden /><span className="min-w-0 flex-1 text-grid leading-snug"><b className="font-semibold" data-keep-words>{f.name}</b><span data-keep-words>: {f.says}</span><span className="block text-xs text-slate-600">{f.why}</span></span><ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden /></Link></li>)}</ul></Panel>) : null}
        <PatientRoad now={a} days={d.days} list={(step) => list(step)} />
      </div>
      <div className="mt-3"><Seg label="Compare by" current={by} items={BY.filter(([k]) => !(k === 'hospital' && centre)).map(([key, label]) => ({ key, label, href: addressOf('/marketing', { by: key === 'campaign' ? null : key, ...parts }) }))} /></div>
      <NumTable title={by === 'campaign' ? 'Campaign by campaign' : by === 'source' ? 'Where the patients heard of us' : by === 'speciality' ? 'What they asked about' : 'Hospital by hospital'} note={<>A patient counts for the last enquiry before the visit.{d.whole ? '' : ' The cost of a campaign for all hospitals is shared by the enquiries each got.'}{d.money ? ' Estimates, not bills.' : ''}</>} cols={cols} rows={rows} keyOf={(r) => r.key} sort={cols.some((c) => c.key === s.sort) ? s.sort! : 'leads'} up={up} by={(key, u) => here({ sort: key, up: u && '1', all: s.all ?? null })}
        none="No enquiry and no campaign in these days." most={s.all === '1' ? undefined : 25} all={here({ sort: s.sort ?? null, up: up && '1', all: '1' })} total="All together" names={by === 'campaign'} />
    </div>
  );
}
