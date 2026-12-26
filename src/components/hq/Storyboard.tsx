import { MessageCircle, Phone } from 'lucide-react';
import Link from '@/components/shared/Link';
import { phoneText } from '@/lib/answers';
import { dayMonth, dayWord } from '@/lib/due';
import { formatRupeesShort } from '@/lib/format';
import { PAYER, plain, sexAge } from '@/lib/line';
import { whereNow, type ChartData } from '@/lib/patient-chart';
import { Say } from './Say';
import { btn, Chip, cx, Face, Risk } from './ui';

const LANG: Record<string, string> = { gu: 'Speaks Gujarati', hi: 'Speaks Hindi', en: 'Speaks English' };
const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <div className="flex items-baseline justify-between gap-3 py-[3px] text-grid"><dt className="shrink-0 text-slate-500">{k}</dt><dd className="min-w-0 truncate text-right font-medium">{children}</dd></div>;
const Group = ({ children }: { children: React.ReactNode }) => <dl className="border-b border-line px-3 py-2 last:border-0">{children}</dl>;

/** Who the patient is, always in sight while the rest of the chart scrolls: where they are now, how to reach them, what to know before speaking to them. */
export function Storyboard({ c, quick }: { c: ChartData; quick: { href: string; label: string }[] }) {
  const p = c.person; const f = c.facts; const phone = f.phones?.[0] ?? null; const top = Math.max(0, ...c.open.filter((o) => o.may).map((o) => o.risk)); const value = Math.max(0, ...c.open.map((o) => o.value ?? 0));
  const more = (
    <>
      <Group>
        {top > 0 ? <Row k="Risk of losing"><Risk v={top} wide /></Row> : null}{value > 0 ? <Row k="Value"><span data-keep-words>{formatRupeesShort(value)}</span></Row> : null}
        {f.payer || f.payer_type ? <Row k="Pays with">{f.payer ? <span data-keep-words title={f.payer}>{f.payer}</span> : PAYER[f.payer_type ?? '']}</Row> : null}
        {f.doctors?.length ? <Row k={f.doctors.length > 1 ? 'Doctors' : 'Doctor'}><span data-keep-words title={f.doctors.map(plain).join(', ')}>{f.doctors.slice(0, 2).map(plain).join(', ')}{f.doctors.length > 2 ? ` +${f.doctors.length - 2}` : ''}</span></Row> : null}{f.case?.open && f.case.counsellor ? <Row k="Counsellor"><span data-keep-words>{plain(f.case.counsellor)}</span></Row> : null}
      </Group>
      <Group>
        {f.area || p.city ? <Row k="Lives in"><span data-keep-words>{[f.area, p.city].filter(Boolean).join(', ')}</span></Row> : null}{(f.phones ?? []).slice(1, 3).map((m) => <Row key={m} k="Other number"><a href={`tel:${m}`} className="tabular-nums hover:underline" data-keep-words>{phoneText(m)}</a></Row>)}
        {f.source ? <Row k="Found us"><span>{f.source}</span></Row> : null}{f.referrer ? <Row k="Sent by"><span data-keep-words>{f.referrer}</span></Row> : null}{f.first_at ? <Row k="With us since"><span data-keep-words>{dayMonth(f.first_at)}</span></Row> : null}
        <Row k="So far"><span data-keep-words>{f.visits}</span> <span>{f.visits === 1 ? 'visit' : 'visits'}</span>, <span data-keep-words>{f.stays}</span> <span>{f.stays === 1 ? 'stay' : 'stays'}</span></Row>{f.next_visit ? <Row k="Next visit"><Link href={`/appointments/${f.next_visit.id}`} className="text-teal-800 hover:underline" data-keep-words>{dayWord(f.next_visit.at)}</Link></Row> : null}
      </Group>
      {c.relatives.length > 0 ? <div className="border-b border-line px-3 py-2"><p className="text-xs font-medium text-slate-500">Family</p><ul>{c.relatives.slice(0, 5).map((r) => <li key={r.id}><Link href={`/people/${r.id}`} className="flex items-baseline justify-between gap-2 py-[3px] text-grid hover:underline"><span className="truncate font-medium" data-keep-words>{r.name}</span><span className="shrink-0 text-xs text-slate-500" data-keep-words>{[r.relation, sexAge(r.age, r.sex)].filter(Boolean).join(', ')}</span></Link></li>)}</ul></div> : null}
      {quick.length > 0 ? <div className="grid gap-1.5 p-3">{quick.map((q) => <Link key={q.href} href={q.href} className={cx(btn(), 'justify-start')}>{q.label}</Link>)}</div> : null}
    </>
  );
  return (
    <section className="overflow-hidden rounded-lg border border-line bg-white xl:sticky xl:top-[calc(68px+var(--alerts,0px))] xl:max-h-[calc(100dvh-84px-var(--alerts,0px))] xl:overflow-y-auto">
      <div className="bg-ink-900 p-3 text-white">
        <div className="flex items-center gap-3"><Face name={p.name} size="lg" /><div className="min-w-0 flex-1"><h1 className="break-words text-name font-semibold leading-tight" data-keep-words>{p.name}</h1><p className="text-xs text-teal-100" data-keep-words>{[sexAge(p.age, p.sex), p.h1].filter(Boolean).join(', ')}</p></div></div>
        <p className="mt-2.5 rounded bg-white/10 px-2 py-1 text-xs font-medium"><Say bits={whereNow(c)} /></p>
      </div>
      <div className="flex gap-1.5 border-b border-line p-3">
        {phone ? <><a href={`tel:${phone}`} className={cx(btn(p.died_on ? 'plain' : 'main', 'md'), 'flex-1')}><Phone className="h-4 w-4" aria-hidden /><span className="tabular-nums" data-keep-words>{phoneText(phone)}</span></a><a href={`https://wa.me/${phone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" aria-label="WhatsApp" className={cx(btn('plain', 'md'), 'px-2.5')}><MessageCircle className="h-4 w-4" aria-hidden /></a></> : <span className="py-1 text-grid text-slate-600">{p.mobile_masked ? <span data-keep-words>{p.mobile_masked}</span> : 'No mobile number'}</span>}
      </div>
      <div className="flex flex-wrap gap-1 border-b border-line px-3 py-2 empty:hidden">
        {f.complaint ? <Chip tone="bad"><Link href={f.complaint.href}>Open complaint</Link></Chip> : null}{f.unhappy ? <Chip tone="bad"><Link href={`/surveys/${f.unhappy.id}`}><span>Unhappy</span>, <span data-keep-words>{f.unhappy.score}</span> <span>of 10</span></Link></Chip> : null}{f.missed > 1 ? <Chip tone="warn"><span>Missed visits</span> <span data-keep-words>{f.missed}</span></Chip> : null}{p.card ? <Chip tone="good"><span data-keep-words>{p.card.tier}</span>{p.card.priority ? <span>goes first</span> : null}</Chip> : null}
        {p.language && LANG[p.language] ? <Chip><span>{LANG[p.language]}</span></Chip> : null}{p.is_training ? <Chip><span>Practice record</span></Chip> : null}</div>
      <div className="hidden xl:block">{more}</div>
      <details className="xl:hidden"><summary className="cursor-pointer px-3 py-2.5 text-head font-medium text-teal-800">More about the patient</summary>{more}</details>
    </section>
  );
}
