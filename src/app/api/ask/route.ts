import { NextResponse, type NextRequest } from 'next/server';
import { modelOn, askModel } from '@/lib/ai-model';
import { ask, type Asked, type AskNames } from '@/lib/ask';
import { fromAnswer, prepare, QUESTION, schemaFor } from '@/lib/ask-ai';
import { firstSort, type QueueData } from '@/lib/line';
import { getActiveRole, getStaffProfile, type StaffRole } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 40;
export type AskAnswer = { words: string[]; facts: string[]; href: string; centre: string | null; total: number; late: number; value: number | null };
/** `more` says that the language model may be asked when the app's own rules found nobody. */
export type AskReply = { answers: AskAnswer[]; more?: boolean; why?: string };
const reply = (r: AskReply, status = 200) => NextResponse.json(r, { status, headers: { 'cache-control': 'no-store' } });

/** How many patients the person would see on a list. */
async function counted(a: Asked, role: StaffRole | null): Promise<AskAnswer | null> {
  const p = a.params; const s = p.sort ? { sort: p.sort, up: p.up } : firstSort(a.list); const id = (v: string) => v || null;
  const { data } = await createClient().schema('crm').rpc('queue', { p: { ...p, ...s, stop: a.list, centre: role?.centre_id ?? a.centre ?? getFilters().centre ?? null, role: role?.role_id ?? null, doctor: id(p.doctor), staff: null, speciality: id(p.speciality), size: 1 } }); const d = data as QueueData | null;
  return d && { words: a.words, facts: a.facts, href: a.href, centre: role?.centre_id ? null : a.centre, total: d.total, late: d.late, value: d.value };
}

/** A question in plain words, answered with a list and how many patients are on it. Nothing leaves the hospital's own server. */
export async function GET(request: NextRequest) {
  const profile = await getStaffProfile(); if (!profile) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 160); if (q.length < 3) return reply({ answers: [] });
  const { data: names } = await createClient().schema('crm').rpc('ask_names'); const role = getActiveRole(profile);
  const answers = (await Promise.all((names ? ask(q, names as AskNames) : []).map((a) => counted(a, role)))).filter((a): a is AskAnswer => Boolean(a));
  return reply({ answers, more: answers.every((a) => a.total === 0) && Boolean(names) && modelOn() });
}

/** The same for a question the app's own rules cannot read. The language model gets it without names and numbers, and only when the person presses the button. */
export async function POST(request: NextRequest) {
  const profile = await getStaffProfile(); if (!profile) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  if (!modelOn()) return reply({ answers: [], why: 'The language model is not connected.' }, 404);
  const body = (await request.json().catch(() => null)) as { q?: unknown } | null; const q = typeof body?.q === 'string' ? body.q.trim().slice(0, 300) : ''; if (q.length < 3) return reply({ answers: [] });
  const { data } = await createClient().schema('crm').rpc('ask_names'); const names = data as AskNames | null; if (!names) return reply({ answers: [], why: 'The lists could not be loaded. Try again.' });
  const role = getActiveRole(profile); const p = prepare(q, names);
  const r = await askModel('ask', null, role?.centre_id ?? p.centre ?? getFilters().centre ?? null, { system: QUESTION, text: p.m.text, schema: schemaFor(names), room: 4000 }, (text) => { const a = fromAnswer(text, p, names); return { value: a, clear: Boolean(a) }; });
  const a = 'value' in r && r.value ? await counted(r.value, role) : null;
  return reply({ answers: a ? [a] : [], why: a ? undefined : ('why' in r && r.why) || 'This does not name a list of patients. Say which patients you mean, for example “surgery patients without a date”.' });
}
