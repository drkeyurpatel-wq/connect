import { NextResponse, type NextRequest } from 'next/server';
import { ask, type AskNames } from '@/lib/ask';
import { firstSort, type QueueData } from '@/lib/line';
import { getActiveRole, getStaffProfile } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export type AskAnswer = { words: string[]; facts: string[]; href: string; centre: string | null; total: number; late: number; value: number | null };

/** A question in plain words, answered with a list and how many patients are on it. Nothing leaves the hospital's own server. */
export async function GET(request: NextRequest) {
  const profile = await getStaffProfile(); if (!profile) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 160); if (q.length < 3) return NextResponse.json({ answers: [] });
  const db = createClient().schema('crm'); const { data: names } = await db.rpc('ask_names'); const role = getActiveRole(profile);
  const answers = await Promise.all((names ? ask(q, names as AskNames) : []).map(async (a): Promise<AskAnswer | null> => {
    const p = a.params; const s = p.sort ? { sort: p.sort, up: p.up } : firstSort(a.list); const id = (v: string) => v || null;
    const { data } = await db.rpc('queue', { p: { ...p, ...s, stop: a.list, centre: role?.centre_id ?? a.centre ?? getFilters().centre ?? null, role: role?.role_id ?? null, doctor: id(p.doctor), staff: null, speciality: id(p.speciality), size: 1 } }); const d = data as QueueData | null;
    return d && { words: a.words, facts: a.facts, href: a.href, centre: role?.centre_id ? null : a.centre, total: d.total, late: d.late, value: d.value };
  }));
  return NextResponse.json({ answers: answers.filter(Boolean) }, { headers: { 'cache-control': 'no-store' } });
}
