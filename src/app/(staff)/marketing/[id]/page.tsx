import { ExternalLink } from 'lucide-react';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { PatientRoad } from '@/components/hq/Campaign';
import { CampaignTexts, type AdText } from '@/components/hq/CampaignTexts';
import { ChangeBox, CodeBox, SpendBox, type CampaignFacts, type Spend } from '@/components/hq/CampaignTools';
import { MoveMark } from '@/components/hq/Cockpit';
import { Facts, type Fact } from '@/components/hq/List';
import { NumTable } from '@/components/hq/NumTable';
import { PeriodBar } from '@/components/hq/PeriodBar';
import { Seg } from '@/components/hq/Seg';
import { SubHead } from '@/components/hq/Table';
import { btn, Chip, cx, Panel, PanelHead } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import Link from '@/components/shared/Link';
import type { AdWord } from '@/lib/ad-words';
import { todayIST } from '@/lib/appointments';
import { back, each, fairBefore, type CampaignData, type CampaignRow } from '@/lib/campaigns';
import { show, type Kind } from '@/lib/cockpit';
import { dayMonth } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { formatRupeesShort } from '@/lib/format';
import { place } from '@/lib/line';
import { CAMPAIGN_KIND } from '@/lib/marketing';
import { partOf, sumBy, type NumCol } from '@/lib/num-table';
import { addressOf } from '@/lib/paged';
import { plusDays, readPeriod, type Period } from '@/lib/period';
import { siteOrigin } from '@/lib/site';
import { requireStaff } from '@/lib/staff';
import { staffNames } from '@/lib/staff-names';
import { createClient } from '@/lib/supabase/server';

const ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
type Campaign = CampaignFacts & { code: string; kind: string; short_code: string | null; created_at: string; source: { name: string } | null; centre: { name: string } | null; about: { name: string } | null };
type Search = { by?: string; days?: string; from?: string; to?: string; sort?: string; up?: string };

/** One campaign: what came of it on the way from the enquiry to the bed, what it cost, and the code to print. */
export default async function CampaignPage({ params, searchParams: s }: { params: { id: string }; searchParams: Search }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('marketing.view') || !ID.test(params.id)) notFound();
  const crm = createClient().schema('crm'); const today = todayIST(); const centre = role?.centre_id ?? getFilters().centre ?? null; const path = `/marketing/${params.id}`;
  const [one, pageRow, spent, sp, written, words] = await Promise.all([
    crm.from('campaign').select('id, name, code, kind, speciality_id, short_code, target_url, budget_paise, starts_on, ends_on, note, active, created_at, source:source_id(name), centre:centre_id(name), about:speciality_id(name)').eq('id', params.id).is('deleted_at', null).maybeSingle(),
    crm.from('landing_page').select('id, slug, title, status').eq('campaign_id', params.id).is('deleted_at', null).order('status', { ascending: false }).limit(1).maybeSingle(),
    crm.from('offline_spend').select('id, spent_on, amount_paise, description').eq('campaign_id', params.id).is('deleted_at', null).order('spent_on', { ascending: false }).order('created_at', { ascending: false }).limit(400),
    permissions.has('marketing.manage') ? crm.from('speciality').select('id, name').eq('active', true).is('deleted_at', null).order('name') : null,
    crm.from('campaign_text').select('id, place, language, body, ready_at, ready_by').eq('campaign_id', params.id).is('deleted_at', null).order('place').order('language').order('created_at').limit(200),
    crm.from('ad_word').select('word, why, stop').eq('active', true).limit(1000)]);
  const c = one.data as unknown as Campaign | null; if (!c) notFound();
  const lp = pageRow.data as { id: string; slug: string; title: string; status: string } | null; const live = lp?.status === 'published';
  // A campaign is first looked at as a whole: from its first day, at most a year back.
  const began = c.starts_on ?? c.created_at.slice(0, 10); const start = began > today ? today : began < plusDays(today, -366) ? plusDays(today, -366) : began; const whole = !s.from && !s.to && (!s.days || s.days === 'all');
  const period: Period = whole ? { key: 'all', from: start, to: today } : readPeriod(s, today); const parts: Record<string, string> = whole ? {} : period.key === 'own' ? { from: period.from, to: period.to } : { days: period.key }; const days = { from: period.from, to: period.to };
  const by = s.by === 'speciality' || (s.by === 'hospital' && !centre) ? s.by : centre || c.centre ? 'speciality' : 'hospital';
  const { data, error } = await crm.rpc('campaigns', { p: { campaign: c.id, from: period.from, to: period.to, centre, by } }); const d = data as CampaignData | null; const names = permissions.has('lead.view');
  const list = (step: string, key?: string) => (names ? addressOf('/marketing/leads', { campaign: c.id, step, key, by, ...days }) : null); const here = (extra: Record<string, string | null | false>) => addressOf(path, { by, ...parts, ...extra });
  const link = c.short_code ? `${siteOrigin()}/go/${c.short_code}` : null; const [svg, png] = link ? await Promise.all([QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }), QRCode.toDataURL(link, { margin: 2, width: 1000, errorCorrectionLevel: 'M' })]) : [null, null];
  const over = Boolean(c.ends_on && c.ends_on < today); const state = !c.active ? 'Stopped' : over ? 'Over' : began > today ? 'Not started yet' : 'Running';
  const head = (
    <SubHead back="Campaigns" backTo="/marketing" title={c.name} note={<><Chip tone={state === 'Running' ? 'good' : undefined}>{state}</Chip> <span>{CAMPAIGN_KIND[c.kind] ?? c.kind}</span>, <span>{c.source?.name}</span>, {c.about ? <><span>{c.about.name}</span>, </> : null}{c.centre ? <span data-keep-words>{place(c.centre.name)}</span> : <span>all hospitals</span>}, {c.ends_on ? <span data-keep-words>{dayMonth(began)} – {dayMonth(c.ends_on)}</span> : <><span>since</span> <span data-keep-words>{dayMonth(began)}</span></>}</>}>
      <PeriodBar path={path} period={period} today={today} keep={{ by: s.by }} first={['all', 'Since it began']} />
      {c.kind === 'camp' ? <Link href={`/camps/${c.id}`} className={cx(btn('main'), 'h-11 md:h-8')}>Screening at this camp</Link> : null}
    </SubHead>);
  const a = d?.all.now ?? null; const b = whole ? null : fairBefore(a, d?.all.before ?? null); const rows = d?.rows ?? [];
  const fact = (label: string, kind: Kind, good: boolean | undefined, now: number | null | undefined, was: number | null | undefined, more: Partial<Fact> = {}): Fact => ({ label, value: <span className="flex items-baseline gap-2"><span data-keep-words>{show(kind, now)}</span><MoveMark m={{ kind, up: good }} now={now ?? null} before={was ?? null} /></span>, ...more });
  const part = (t: typeof a, k: 'spoken' | 'came') => (t ? partOf(t[k] ?? 0, t.leads ?? 0) : null); const ret = back(a?.value, a?.spend);
  const facts: Fact[] = [
    fact('Opened', 'n', true, a?.opened ?? 0, b?.opened, { note: d?.whole === false && !c.centre ? 'in all hospitals' : 'link or code' }), fact('Enquiries', 'n', true, a?.leads ?? 0, b?.leads, { href: list('leads') ?? undefined }), fact('Spoken to', 'percent', true, part(a, 'spoken'), part(b, 'spoken'), { href: list('silent') ?? undefined, note: <><span data-keep-words>{((a?.leads ?? 0) - (a?.spoken ?? 0)).toLocaleString('en-IN')}</span> <span>never reached</span></> }),
    fact('Admitted', 'n', true, a?.admitted ?? 0, b?.admitted, { href: list('admitted') ?? undefined, note: d?.money && a?.value ? <><span data-keep-words>{formatRupeesShort(a.value)}</span> <span>in estimates</span></> : undefined }), fact('Spent', 'rupees', undefined, a?.spend ?? 0, b?.spend, { note: d?.whole === false && !c.centre ? 'share of this hospital' : 'in these days' }),
    fact('One enquiry costs', 'rupees', false, each(a?.spend, a?.leads), each(b?.spend, b?.leads)), fact('One admission costs', 'rupees', false, each(a?.spend, a?.admitted), each(b?.spend, b?.admitted)), ...(d?.money && ret !== null ? [{ label: 'Back for ₹1', value: <span data-keep-words>₹{ret.toLocaleString('en-IN')}</span>, note: 'in estimates, not bills' }] : []),
  ];
  const n = (key: 'leads' | 'booked' | 'came' | 'advised' | 'admitted', label: string, more: Partial<NumCol<CampaignRow>> = {}): NumCol<CampaignRow> => ({ key, label, v: (r) => r[key], href: (r) => list(key, r.key), ...more });
  const cols: NumCol<CampaignRow>[] = [
    { key: 'name', label: by === 'hospital' ? 'Hospital' : 'Speciality', v: (r) => (by === 'hospital' ? place(r.name) : r.name) }, n('leads', 'Enquiries', { bar: true }), { key: 'spoken', label: 'Spoken to', kind: 'percent', v: (r) => partOf(r.spoken, r.leads), href: (r) => list('spoken', r.key), total: (x) => partOf(sumBy(x, (r) => r.spoken), sumBy(x, (r) => r.leads)), bad: (r) => r.leads >= 20 && (partOf(r.spoken, r.leads) ?? 100) < 70 },
    n('booked', 'Booked', { desk: true }), n('came', 'Came'), n('advised', 'Advised', { help: 'Surgery or admission advised' }), n('admitted', 'Admitted'), ...(by === 'hospital' ? [{ key: 'one', label: 'One admission', kind: 'rupees' as const, v: (r: CampaignRow) => each(r.spend, r.admitted), total: (x: CampaignRow[]) => each(sumBy(x, (r) => r.spend), sumBy(x, (r) => r.admitted)) }] : []),
    ...(d?.money ? [{ key: 'value', label: 'Estimates', kind: 'rupees' as const, help: 'Of those admitted, not bills', v: (r: CampaignRow) => r.value }] : []),
  ];
  const may = permissions.has('marketing.manage'); const drafts = (written.data ?? []) as (Omit<AdText, 'ready_name'> & { ready_by: string | null })[]; const people = await staffNames(drafts.map((t) => t.ready_by));
  const texts: AdText[] = drafts.map(({ ready_by, ...t }) => ({ ...t, ready_name: ready_by ? people[ready_by] ?? null : null }));
  return (
    <div>
      {head}
      {error || !d ? <div className="mt-3"><Failed /></div> : <Facts items={facts} />}
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="min-w-0">{error || !d ? null : <>
          <PatientRoad now={a} days={d.days} list={(step) => list(step)} />
          {centre || c.centre ? null : <div className="mt-3"><Seg label="Compare by" current={by} items={[['hospital', 'Hospital'], ['speciality', 'Speciality']].map(([key, label]) => ({ key, label, href: addressOf(path, { by: key, ...parts }) }))} /></div>}
          <NumTable title={by === 'hospital' ? 'Hospital by hospital' : 'What they asked about'} cols={cols} rows={rows.filter((r) => r.leads > 0 || (r.spend ?? 0) > 0)} keyOf={(r) => r.key} sort={cols.some((x) => x.key === s.sort) ? s.sort! : 'leads'} up={s.up === '1'} by={(key, u) => here({ sort: key, up: u && '1' })} none="No enquiry in these days." total="All together" names={by === 'hospital'} /></>}
          {may || texts.length > 0 ? <CampaignTexts campaign={c.id} rows={texts} words={(words.data ?? []) as AdWord[]} may={may} /> : null}
        </div>
        <div className="min-w-0 space-y-3">
          {link && svg && png ? <CodeBox svg={svg} png={png} link={link} name={c.name} opens={live ? 'Opens the landing page of this campaign.' : c.target_url ? 'Opens the page you chose.' : 'Opens the enquiry form of Health1.'} /> : null}
          <Panel className="overflow-hidden"><PanelHead title="Landing page">{lp ? <Link href={`/marketing/pages/${lp.id}`} className={cx(btn(), 'max-lg:h-11')}>{may ? 'Change' : 'Look'}</Link> : may ? <Link href={`/marketing/pages/new?campaign=${c.id}`} className={cx(btn(), 'max-lg:h-11')}>Make one</Link> : null}</PanelHead>
            <div className="p-3 text-grid">{lp ? <p className="flex flex-wrap items-center gap-2"><Chip tone={live ? 'good' : undefined}>{live ? 'Live' : 'Draft'}</Chip><span className="min-w-0 truncate font-medium" data-keep-words>{lp.title}</span>{live ? <a href={`/p/${lp.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-teal-800 hover:underline"><span>Open it</span><ExternalLink className="h-3.5 w-3.5" aria-hidden /></a> : null}</p> : <p className="text-slate-600">This campaign has no page of its own.</p>}</div></Panel>
          <SpendBox id={c.id} today={today} rows={(spent.data ?? []) as Spend[]} ever={Number(d?.ever ?? sumBy((spent.data ?? []) as Spend[], (r) => Number(r.amount_paise)))} budget={c.budget_paise ? Number(c.budget_paise) : null} may={may} />
          {may ? <ChangeBox c={c} page={live} specialities={(sp?.data ?? []) as { id: string; name: string }[]} /> : c.note ? <Panel className="overflow-hidden"><PanelHead title="Note" /><p className="p-3 text-grid" data-keep-words>{c.note}</p></Panel> : null}
        </div>
      </div>
    </div>
  );
}
