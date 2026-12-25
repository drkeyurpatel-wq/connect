'use server';

import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import type { DoState } from './do/actions';
import { clean } from '@/lib/plain-error';

const uuid = z.string().uuid(); const ids = z.array(uuid).max(200); const keys = z.array(z.string().regex(/^[a-z_]{2,20}:[0-9a-f-]{36}$/)).max(200);
const text = (v: FormDataEntryValue | null) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** The people at the desk this work belongs to, the one with the least to do first. `rows` are patients nobody has yet ('kind:id'). */
export async function staffFor(tasks: string[], rows: string[] = []): Promise<{ id: string; name: string; n: number }[]> {
  const t = ids.safeParse(tasks); const r = keys.safeParse(rows); if (!t.success || !r.success || t.data.length + r.data.length === 0) return [];
  const { data } = await createClient().schema('crm').rpc('staff_for', { p_tasks: t.data, p_rows: r.data });
  return (data ?? []) as { id: string; name: string; n: number }[];
}

export async function giveTasks(tasks: string[], staff: string, rows: string[] = []): Promise<{ error?: string; n?: number }> {
  const t = ids.safeParse(tasks); const r = keys.safeParse(rows); const s = uuid.safeParse(staff); if (!t.success || !r.success || !s.success) return { error: 'Pick a person.' };
  const { data, error } = await createClient().schema('crm').rpc('tasks_give', { p_tasks: t.data, p_staff: s.data, p_rows: r.data });
  return error ? { error: clean(error.code, error.message) } : { n: Number(data ?? 0) };
}

/** What the patient said, saved from the panel beside a list. The list stays where it is. */
export async function saveCallHere(_prev: DoState, form: FormData): Promise<DoState> {
  const task = uuid.safeParse(form.get('task_id')); const answer = text(form.get('answer'));
  if (!task.success || !answer) return { error: 'Pick what happened on the call.' };
  const p = {
    note: text(form.get('note')), slot: text(form.get('slot')), consultant_id: text(form.get('consultant_id')), on: text(form.get('on')), at: text(form.get('at')), reason: text(form.get('reason')),
    lost_to: text(form.get('lost_to')), have_report: form.get('have_report') === 'yes', tests: form.getAll('tests').map(String),
  };
  if (form.get('needs_slot') && !p.slot) return { error: 'Pick the doctor, the day and the time.' };
  if (form.get('needs_tests') && p.tests.length === 0) return { error: 'Tick the tests you spoke about.' };
  const { error } = await createClient().schema('crm').rpc('call_save', { p_task: task.data, p_answer: answer, p });
  return error ? { error: clean(error.code, error.message) } : { ok: Date.now() };
}

/** Work that only needs to be marked: done, bed ready, patient received, answer read. */
export async function tickHere(_prev: DoState, form: FormData): Promise<DoState> {
  const task = uuid.safeParse(form.get('task_id')); const subject = uuid.safeParse(form.get('subject_id')); const how = form.get('how');
  if (!task.success || (how !== 'done' && !subject.success)) return { error: 'Something went wrong. Open the list again.' };
  const crm = createClient().schema('crm'); const what = subject.success ? subject.data : null;
  const { error } = how === 'seen' ? await crm.rpc('desk_ask_seen', { p_ask: what }) : how === 'bed' ? await crm.rpc('bed_set_status', { p_bed: what, p_status: 'ready', p_note: null })
    : how === 'ward' ? await crm.rpc('admission_ward_accept', { p_admission: what }) : await crm.rpc('task_complete', { p_task: task.data, p_note: text(form.get('note')) ?? null });
  return error ? { error: clean(error.code, error.message) } : { ok: Date.now() };
}

type Fields = { id: string | null; get: (k: string) => string | null };
const word = /^[a-z_]{2,20}$/; const day = /^\d{4}-\d{2}-\d{2}$/;
/** Every next step that can be done in the panel: which function carries it out, and with what. The function decides whether the person may. */
const STEPS: Record<string, { rpc: string; args: (f: Fields) => Record<string, unknown> }> = {
  theatre: { rpc: 'ot_step', args: (f) => ({ p_booking: f.id, p_step: f.get('step'), p_reason_code: f.get('reason'), p_out_to: f.get('to') }) },
  give_bed: { rpc: 'admission_assign_bed', args: (f) => ({ p_admission: f.id, p_bed: f.get('bed') }) },
  keep_bed: { rpc: 'bed_reserve', args: (f) => ({ p_bed: f.get('bed'), p_case: f.id }) },
  bed_ready: { rpc: 'bed_set_status', args: (f) => ({ p_bed: f.id, p_status: 'ready', p_note: null }) },
  received: { rpc: 'admission_ward_accept', args: (f) => ({ p_admission: f.id }) },
  arrived: { rpc: 'admission_arrive', args: (f) => ({ p_case: f.id }) },
  plan: { rpc: 'stay_set_plan', args: (f) => ({ p_admission: f.id, p_plan: f.get('note'), p_expected_discharge_on: day.test(f.get('on') ?? '') ? f.get('on') : null }) },
  fit: { rpc: 'discharge_mark_fit', args: (f) => ({ p_admission: f.id, p_type: 'routine' }) },
  going: { rpc: 'discharge_step_set', args: (f) => ({ p_step: f.id, p_status: f.get('step') === 'skipped' ? 'skipped' : 'done', p_note: f.get('note') }) },
  left: { rpc: 'discharge_complete', args: (f) => ({ p_case: f.id }) },
  test: { rpc: 'order_step', args: (f) => ({ p_order: f.id, p_step: f.get('step'), p_critical: f.get('critical') === 'yes' }) },
  test_plan: { rpc: 'order_plan', args: (f) => ({ p_order: f.id, p_plan: f.get('step'), p_on: day.test(f.get('on') ?? '') ? f.get('on') : null, p_reason: f.get('reason'), p_note: null }) },
  test_seen: { rpc: 'order_see', args: (f) => ({ p_order: f.id, p_next: f.get('step'), p_note: f.get('note'), p_on: day.test(f.get('on') ?? '') ? f.get('on') : null, p_text: f.get('what') }) },
  visit: { rpc: 'opd_step', args: (f) => ({ p_visit: f.id, p_step: f.get('step') }) },
  visit_done: { rpc: 'opd_finish', args: (f) => ({ p_visit: f.id }) },
  check_in: { rpc: 'opd_check_in', args: (f) => ({ p_appointment: f.id }) },
  insurance_sent: { rpc: 'insurance_request_update', args: (f) => ({ p_id: f.id, p_action: 'sent', p: {} }) },
};

export async function stepHere(_prev: DoState, form: FormData): Promise<DoState> {
  const step = STEPS[String(form.get('do') ?? '')]; const id = uuid.safeParse(form.get('id'));
  if (!step || !id.success) return { error: 'Something went wrong. Open the list again.' };
  const get = (k: string) => { const v = text(form.get(k)); if (!v) return null; if (k === 'bed') return uuid.safeParse(v).success ? v : null; if (k === 'step' || k === 'to') return word.test(v) ? v : null; return v.slice(0, 500); };
  const { error } = await createClient().schema('crm').rpc(step.rpc, step.args({ id: id.data, get }));
  return error ? { error: clean(error.code, error.message) } : { ok: Date.now() };
}
