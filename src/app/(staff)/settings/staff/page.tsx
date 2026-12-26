import { notFound } from 'next/navigation';
import { Plus } from 'lucide-react';
import { Bar, Find, Pager } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { SubHead, Table } from '@/components/hq/Table';
import { btn, Chip } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import Link from '@/components/shared/Link';
import { clock, dayMonth, dayWord } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { addressOf, pageOf, textOf } from '@/lib/paged';
import { getActiveRole, requireStaff } from '@/lib/staff';
import type { StaffPage, StaffRow } from '@/lib/staff-admin';
import { createClient } from '@/lib/supabase/server';

const NEED = [['', 'Everybody'], ['role', 'No role yet'], ['pin', 'No PIN yet'], ['doctor', 'Doctor not chosen'], ['off', 'No longer here']] as const; const BASE = '/settings/staff';

/** Everybody who signs in, with what is still missing before they can work. */
export default async function StaffListPage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { profile, permissions } = await requireStaff(); if (!permissions.has('staff.manage')) notFound();
  const role = getActiveRole(profile); const centre = role?.centre_id ?? getFilters().centre ?? null; const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const need = NEED.find(([k]) => k === textOf(searchParams.need))?.[0] ?? '';
  const { data, error } = await createClient().schema('crm').rpc('staff_list', { p: { q, need, centre, page } }); const d = (data ?? null) as StaffPage | null; const at = (x: { need?: string; page?: number }) => addressOf(BASE, { need: x.need ?? need, q, page: x.page });
  const many = !centre; const n = d ? { '': d.counts.all, role: d.counts.role, pin: d.counts.pin, doctor: d.counts.doctor, off: d.counts.off } : null;
  return (
    <>
      <SubHead back="Settings" backTo="/settings" title="Staff" note={<span>Everyone who signs in, with their role. Each person chooses their own PIN from a link.</span>}><Link href={`${BASE}/new`} className={btn('main')}><Plus className="h-4 w-4" aria-hidden /><span>Add a person</span></Link></SubHead>
      {searchParams.saved ? <p role="status" className="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-grid font-medium text-emerald-900">Saved.</p> : null}
      {error || !d ? <Failed /> : <>
        <Bar><Seg label="Staff" current={need} items={NEED.map(([key, label]) => ({ key, label, href: at({ need: key }), n: n?.[key], late: key === 'role' || key === 'doctor' }))} /><Find path={BASE} q={q} label="Name, role or last digits" keep={{ need }} /></Bar>
        <Table<StaffRow> tight rows={d.rows} href={(r) => `${BASE}/${r.id}`} none={q ? 'Nobody fits this search.' : need === 'role' ? 'Everybody has a role.' : need === 'pin' ? 'Everybody has a PIN.' : need === 'doctor' ? 'Every doctor is joined to a sign-in.' : need === 'off' ? 'Nobody has left.' : 'Nobody has been added yet.'} cols={[
          { key: 'name', label: 'Name', w: 240, main: true, cell: (r) => <span className="font-semibold" data-keep-words>{r.name}</span> },
          { key: 'role', label: 'Role', cell: (r) => (r.roles ? <span className="block min-w-0 break-words">{r.roles}</span> : <Chip tone="bad">No role yet</Chip>) },
          ...(many ? [{ key: 'centre', label: 'Hospital', w: 120, cell: (r: StaffRow) => <span className="text-slate-700" data-keep-words>{r.centre}</span> }] : []),
          { key: 'mobile', label: 'Mobile', w: 110, cell: (r) => <span className="tabular-nums text-slate-600" data-keep-words>••• {r.last4}</span> },
          { key: 'in', label: 'Last signed in', w: 210, cell: (r) => (!r.on ? <Chip>No longer here</Chip> : <span className="flex flex-wrap items-center gap-1.5">{r.no_pin ? <Chip tone="warn">No PIN yet</Chip> : r.last_in ? <span className="whitespace-nowrap tabular-nums text-slate-700" data-keep-words>{dayWord(r.last_in) === 'today' ? clock(r.last_in) : `${dayMonth(r.last_in)}, ${clock(r.last_in)}`}</span> : <span className="text-slate-600">Not yet</span>}{r.no_doctor ? <Chip tone="bad">Doctor not chosen</Chip> : null}</span>) },
        ]} />
        <Pager page={page} size={d.size} total={d.total} to={(k) => at({ page: k })} /></>}
    </>
  );
}
