import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Seg } from '@/components/hq/Seg';
import { SubHead, Table } from '@/components/hq/Table';
import { btn, Chip, cx, field, Panel } from '@/components/hq/ui';
import { deviceWords } from '@/lib/device';
import { clock, dayMonth, todayHere } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { getActiveRole, requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { addressOf, textOf } from '@/lib/paged';
import { changeWord, LOOKED, type LogPage, type LogRow, VERB, whatWord } from '@/lib/who-looked';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const DAYS = [['1', 'One day'], ['7', '7 days'], ['30', '30 days']] as const; const BASE = '/settings/audit';

/** What is behind one line: whose account, what was changed, or from where somebody signed in. */
function Details({ r }: { r: LogRow }) {
  const where = [deviceWords(r.agent), r.from].filter(Boolean).join(', ');
  return (
    <span className="block max-w-full break-words text-xs text-slate-700">
      {r.about ? <span data-keep-words className="font-medium">{r.about}{r.changes?.length || where ? ': ' : ''}</span> : null}
      {r.changes?.length ? <span data-keep-words>{r.changes.map(changeWord).join('; ')}</span> : null}
      {where ? <span data-keep-words>{where}</span> : null}
      {r.first ? <> <Chip tone="warn">First time on this device</Chip></> : null}
      {r.past ? <> <Chip tone="warn">Not from the sign-in page of this version</Chip></> : null}
    </span>
  );
}

/** Who opened, changed or downloaded what, and who signed in. For those who hold the right to see the log. */
export default async function WhoLookedPage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { profile, permissions } = await requireStaff(); if (!permissions.has('audit.view')) notFound();
  const role = await getActiveRole(profile); const centre = role?.centre_id ?? getFilters().centre ?? null; const crm = createClient().schema('crm'); const today = todayHere();
  const what = LOOKED.find(([k]) => k === textOf(searchParams.what))?.[0] ?? 'all'; const days = DAYS.find(([k]) => k === textOf(searchParams.days))?.[0] ?? '1'; const staff = uuid.test(textOf(searchParams.staff)) ? textOf(searchParams.staff) : '';
  const typed = textOf(searchParams.patient).trim().slice(0, 40); const day = /^\d{4}-\d{2}-\d{2}$/.test(textOf(searchParams.day)) && textOf(searchParams.day) <= today ? textOf(searchParams.day) : today; const before = textOf(searchParams.before);
  // The patient comes as an id from the chart, or as a Health1 ID that somebody typed.
  const { data: found } = uuid.test(typed) ? { data: { id: typed } } : typed ? await crm.from('person').select('id').ilike('health1_id', typed.replace(/[%_\\]/g, '')).is('deleted_at', null).maybeSingle() : { data: null };
  const person = (found as { id: string } | null)?.id ?? ''; const lost = typed !== '' && !person;
  const [{ data, error }, { data: people }] = await Promise.all([
    lost ? Promise.resolve({ data: null, error: null }) : crm.rpc('audit_look', { p: { what, days, day, staff, person, centre, before: Number.isNaN(Date.parse(before)) ? '' : before } }),
    (centre ? crm.from('staff').select('id, full_name').eq('centre_id', centre) : crm.from('staff').select('id, full_name')).is('deleted_at', null).order('full_name').limit(1000),
    crm.rpc('log_read', { p_table: 'who_looked', p_row_id: person || null, p_person_id: person || null, p_centre_id: centre ?? profile.home_centre_id }),
  ]);
  if (error) throw new Error(error.message);
  const page = (data ?? null) as LogPage | null; const rows = (page?.rows ?? []).map((r, i) => ({ ...r, id: String(i) })); const names = (people ?? []) as { id: string; full_name: string }[];
  const at = (more: Record<string, string>) => addressOf(BASE, { what: what === 'all' ? '' : what, days: days === '1' ? '' : days, day: day === today ? '' : day, staff, patient: person || typed, ...more });
  const many = rows.some((r) => r.centre); const oneDay = days === '1';
  return (
    <>
      <SubHead back="Settings" backTo="/settings" title="Who looked at what" note={<span>Every patient record that was opened, changed or downloaded, and every sign-in. What the app writes by itself is left out.</span>} />
      <div className="mt-3 flex flex-wrap items-center gap-2"><Seg label="What to show" current={what} items={LOOKED.map(([key, label]) => ({ key, label, href: at({ what: key === 'all' ? '' : key }) }))} /><Seg label="How far back" current={days} items={DAYS.map(([key, label]) => ({ key, label, href: at({ days: key === '1' ? '' : key }) }))} /></div>
      <form className="mt-2 grid grid-cols-1 items-end gap-2 sm:grid-cols-2 xl:grid-cols-[170px_260px_260px_auto_1fr]">
        {what === 'all' ? null : <input type="hidden" hidden name="what" value={what} />}{oneDay ? null : <input type="hidden" hidden name="days" value={days} />}
        <label className="block text-xs font-medium text-slate-700"><span>{oneDay ? 'Day' : 'Until'}</span><input type="date" name="day" defaultValue={day} max={today} className={cx(field, 'mt-1')} /></label>
        <label className="block text-xs font-medium text-slate-700"><span>Who</span><select name="staff" defaultValue={staff} className={cx(field, 'mt-1')}><option value="">Everybody</option>{names.map((n) => <option key={n.id} value={n.id}>{n.full_name}</option>)}</select></label>
        <label className="block text-xs font-medium text-slate-700"><span>Health1 ID of the patient</span><input name="patient" defaultValue={page?.person?.h1 ?? (uuid.test(typed) ? '' : typed)} placeholder="H1-00001071" autoComplete="off" className={cx(field, 'mt-1')} /></label>
        <button className={cx(btn('main', 'md'), 'max-xl:h-11')}>Show</button>
      </form>
      {page?.person ? <p className="mt-2 text-grid"><span>About</span> <Link href={`/people/${page.person.id}`} className="font-semibold text-teal-800 hover:underline"><span data-keep-words>{page.person.name}, {page.person.h1}</span></Link> <Link href={at({ patient: '' })} className="ml-2 text-teal-800 underline underline-offset-2">Show all patients</Link></p> : null}
      {lost ? <Panel className="mt-3"><p className="px-4 py-10 text-center text-head font-semibold">No patient has the Health1 ID “{typed}”.</p></Panel> : (
        <Table<LogRow & { id: string }> tight rows={rows} none={what === 'download' ? 'Nothing was downloaded in this time.' : 'Nothing to show for this time.'} cols={[
          { key: 'at', label: 'When', w: oneDay ? 90 : 130, cell: (r) => <span className="whitespace-nowrap tabular-nums text-slate-700" data-keep-words>{oneDay ? clock(r.at) : `${dayMonth(r.at)}, ${clock(r.at)}`}</span> },
          { key: 'who', label: 'Who', w: 200, main: true, cell: (r) => (r.who && r.who_id ? <Link href={at({ staff: r.who_id })} className="font-semibold hover:underline"><span data-keep-words>{r.who}</span></Link> : <span className="font-medium text-slate-700">{r.by_link ? 'The patient, with the link' : 'Without a sign-in'}</span>) },
          { key: 'what', label: 'Did what', w: 270, cell: (r) => (r.locked ? <span className="font-medium text-red-700">Locked out for {r.locked} minutes: wrong PIN</span> : <span><span className={cx('font-medium', r.action === 'export' && 'text-amber-800')}>{VERB[r.action]}</span>{r.action === 'sign_in' ? null : <> <span className="text-slate-700">{whatWord(r.what)}</span></>}</span>) },
          { key: 'person', label: 'Patient', w: 230, cell: (r) => (r.person ? <Link href={at({ patient: r.person.id })} className="hover:underline"><span data-keep-words><b className="font-semibold">{r.person.name}</b> <span className="whitespace-nowrap text-xs text-slate-500">{r.person.h1}</span></span></Link> : r.people ? <span className="tabular-nums text-slate-700">{r.people === 1 ? '1 patient' : `${r.people} ${r.people === 1 ? 'patient' : 'patients'}`}</span> : null) },
          ...(many ? [{ key: 'centre', label: 'Hospital', w: 110, cell: (r: LogRow) => (r.centre ? <span className="text-slate-700">{r.centre}</span> : null) }] : []),
          { key: 'changes', label: 'Details', cell: (r) => <Details r={r} /> },
        ]} />
      )}
      {page?.before ? <p className="mt-3 text-center"><Link href={at({ before: page.before })} className={btn('plain', 'md')}>Earlier</Link></p> : null}
    </>
  );
}
