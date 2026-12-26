'use server';

import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import type { DoState } from './do/actions';
import type { Reason } from '@/lib/answers';
import { parseRupees } from '@/lib/format';
import { clean } from '@/lib/plain-error';

const uuid = z.string().uuid(); const ids = z.array(uuid).max(2000); const keys = z.array(z.string().regex(/^[a-z_]{2,20}:[0-9a-f-]{36}$/)).max(200);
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
    what: text(form.get('what')), minutes: text(form.get('minutes')), came_by: text(form.get('came_by')), centre_id: uuid.safeParse(form.get('centre_id')).data, lost_to: text(form.get('lost_to')), have_report: form.get('have_report') === 'yes', tests: form.getAll('tests').map(String), category: text(form.get('category')), severity: text(form.get('severity')),
  };
  if (form.get('needs_slot') && !p.slot) return { error: 'Pick the doctor, the day and the time.' };
  if (form.get('needs_tests') && p.tests.length === 0) return { error: 'Tick the tests you spoke about.' };
  if (form.get('needs_kind') && !p.category) return { error: 'Pick what it is about.' };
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

/** A paper of a surgery patient, ticked in the panel beside the list. */
export async function tickPaper(item: string, status: 'done' | 'waived' | 'blocked' | 'pending', note: string): Promise<{ error?: string }> {
  const p = z.object({ item: uuid, status: z.enum(['done', 'waived', 'blocked', 'pending']), note: z.string().trim().max(300) }).safeParse({ item, status, note });
  if (!p.success) return { error: 'Something went wrong. Open the list again.' };
  const { error } = await createClient().schema('crm').rpc('checklist_item_set', { p_item: p.data.item, p_status: p.data.status, p_note: p.data.note || null });
  return error ? { error: clean(error.code, error.message) } : {};
}

type Fields = { id: string | null; get: (k: string) => string | null };
/** Rupees as they were typed, in paise. A wrong amount is found before anything is saved. */
const paise = (f: Fields) => { const v = f.get('amount'); return v ? parseRupees(v) : null; };
const word = /^[a-z_]{2,20}$/; const day = /^\d{4}-\d{2}-\d{2}$/; const hhmm = /^\d{2}:\d{2}$/;
const badAmount = (f: Fields) => (f.get('amount') && paise(f) === null ? 'The amount must be in rupees, for example 85000.' : null);
/** Every next step that can be done in the panel: which function carries it out, and with what. The function decides whether the person may. */
const STEPS: Record<string, { rpc: string; check?: (f: Fields) => string | null; args: (f: Fields) => Record<string, unknown> }> = {
  theatre: { rpc: 'ot_step', args: (f) => ({ p_booking: f.id, p_step: f.get('step'), p_reason_code: f.get('reason'), p_out_to: f.get('to') }) },
  implant: { rpc: 'ot_details', args: (f) => ({ p_booking: f.id, p: f.get('step') === 'no' ? { implant_needed: false } : { implant_needed: true, implant_ready: true } }) },
  anaesthetist: { rpc: 'ot_details', check: (f) => ((f.get('who') ?? '').length < 3 ? 'Write who gives the anaesthesia.' : null), args: (f) => ({ p_booking: f.id, p: { anaesthetist: f.get('who') } }) },
  give_bed: { rpc: 'admission_assign_bed', args: (f) => ({ p_admission: f.id, p_bed: f.get('bed') }) },
  keep_bed: { rpc: 'bed_reserve', args: (f) => ({ p_bed: f.get('bed'), p_case: f.id }) },
  bed_ready: { rpc: 'bed_set_status', args: (f) => ({ p_bed: f.id, p_status: 'ready', p_note: null }) },
  received: { rpc: 'admission_ward_accept', args: (f) => ({ p_admission: f.id }) },
  arrived: { rpc: 'admission_arrive', args: (f) => ({ p_case: f.id }) },
  /** From the chart: this patient is told to come at once. The id is the patient's. */
  announce: { rpc: 'emergency_announce', check: (f) => (!f.get('what') ? 'Write what happened.' : !uuid.safeParse(f.get('centre_id')).success ? 'Pick the hospital.' : null), args: (f) => ({ p: { person_id: f.id, centre_id: f.get('centre_id'), what: f.get('what'), minutes: f.get('minutes'), came_by: f.get('came_by') } }) },
  /** An emergency on its way: comes later, needed no bed, or never came. */
  coming: { rpc: 'emergency_step', check: (f) => (f.get('step') === 'seen' && !f.get('note') ? 'Write what was done for the patient.' : null), args: (f) => ({ p_id: f.id, p_step: f.get('step'), p: { note: f.get('note'), minutes: f.get('minutes') } }) },
  plan: { rpc: 'stay_set_plan', args: (f) => ({ p_admission: f.id, p_plan: f.get('note'), p_expected_discharge_on: day.test(f.get('on') ?? '') ? f.get('on') : null }) },
  fit: { rpc: 'discharge_mark_fit', args: (f) => ({ p_admission: f.id, p_type: 'routine' }) },
  going: { rpc: 'discharge_step_set', args: (f) => ({ p_step: f.id, p_status: f.get('step') === 'skipped' ? 'skipped' : 'done', p_note: f.get('note') }) },
  left: { rpc: 'discharge_complete', args: (f) => ({ p_case: f.id }) },
  test: { rpc: 'order_step', args: (f) => ({ p_order: f.id, p_step: f.get('step'), p_critical: f.get('critical') === 'yes' }) },
  test_plan: { rpc: 'order_plan', args: (f) => ({ p_order: f.id, p_plan: f.get('step'), p_on: day.test(f.get('on') ?? '') ? f.get('on') : null, p_reason: f.get('reason'), p_note: null }) },
  test_seen: { rpc: 'order_see', args: (f) => ({ p_order: f.id, p_next: f.get('step'), p_note: f.get('note'), p_on: day.test(f.get('on') ?? '') ? f.get('on') : null, p_text: f.get('what') }) },
  visit: { rpc: 'opd_step', args: (f) => ({ p_visit: f.id, p_step: f.get('step') }) },
  basics: { rpc: 'person_basics', check: (f) => (f.get('age') || f.get('gender') ? null : 'Fill in the age, or man or woman.'), args: (f) => ({ p_person: f.id, p_age: f.get('age') ? Number(f.get('age')) : null, p_gender: f.get('gender') ?? null }) },
  visit_done: { rpc: 'opd_finish', args: (f) => ({ p_visit: f.id }) },
  check_in: { rpc: 'opd_check_in', args: (f) => ({ p_appointment: f.id }) },
  /** The desk says so for a doctor who does not use the app. */
  video: { rpc: 'video_start', args: (f) => ({ p_appointment: f.id }) },
  session: { rpc: 'daycare_step', check: (f) => (f.get('step')?.startsWith('cancel') && !f.get('note') ? 'Write why the session is cancelled.' : null), args: (f) => ({ p_session: f.id, p_step: f.get('step'), p_note: f.get('note') }) },
  seat: { rpc: 'daycare_seat', check: (f) => (f.get('chair') ? null : 'Pick the chair.'), args: (f) => ({ p_session: f.id, p_chair: f.get('chair') }) },
  check: { rpc: 'health_check_step', check: (f) => (f.get('step') === 'cancel' && !f.get('note') ? 'Write why the health check is cancelled.' : null), args: (f) => ({ p_check: f.id, p_step: f.get('step'), p_note: f.get('note') }) },
  check_move: { rpc: 'health_check_move', check: (f) => (day.test(f.get('on') ?? '') ? null : 'Pick the new day.'), args: (f) => ({ p_check: f.id, p_day: f.get('on'), p_time: hhmm.test(f.get('at') ?? '') ? f.get('at') : null }) },
  /** A second opinion: to a doctor, written down, or not needed any more. */
  opinion: { rpc: 'second_opinion_step', check: (f) => (f.get('step') === 'assign' && !f.get('chair') ? 'Pick the doctor.' : f.get('step') === 'opinion' && (f.get('text') ?? '').length < 10 ? 'Write the opinion in a sentence or more.' : f.get('step') === 'opinion' && !f.get('to') ? 'Pick what the doctor advises.' : f.get('step') === 'cancel' && !f.get('note') ? 'Write why it is not needed.' : null),
    args: (f) => ({ p_id: f.id, p_step: f.get('step'), p_consultant: f.get('chair'), p_text: f.get('step') === 'opinion' ? f.get('text') : f.get('note'), p_advice: f.get('to'), p_how: null }) },
  care: { rpc: 'home_care_step', check: (f) => (f.get('step') === 'cancel' && !f.get('note') ? 'Write why it is not needed.' : null), args: (f) => ({ p_request: f.id, p_step: f.get('step'), p_note: f.get('note') }) },
  care_visit: { rpc: 'home_care_visit_save', check: (f) => (f.get('step') === 'missed' && !f.get('note') ? 'Write why the visit was missed.' : ['move', 'again'].includes(f.get('step') ?? '') && !day.test(f.get('on') ?? '') ? 'Pick the new day.' : null), args: (f) => ({ p_visit: f.id, p: { step: f.get('step'), note: f.get('note'), on: day.test(f.get('on') ?? '') ? f.get('on') : null } }) },
  care_call: { rpc: 'home_care_call_save', check: (f) => (f.get('step') === 'problem' && !f.get('note') ? 'Write what the problem is.' : null), args: (f) => ({ p_request: f.id, p: { step: f.get('step'), note: f.get('note') } }) },
  insurance_new: { rpc: 'insurance_request_create', check: (f) => (!uuid.safeParse(f.get('payer')).success ? 'Pick the insurer or scheme.' : badAmount(f)), args: (f) => ({ p: { [f.get('at_stay') === 'yes' ? 'admission_id' : 'admission_case_id']: f.id, kind: f.get('kind') ?? 'preauth', payer_id: f.get('payer'), tpa_name: f.get('tpa'), requested_paise: paise(f), note: f.get('note') } }) },
  insurance_sent: { rpc: 'insurance_request_update', check: badAmount, args: (f) => ({ p_id: f.id, p_action: 'sent', p: { requested_paise: paise(f), claim_ref: f.get('claim_ref') } }) },
  insurance_answered: { rpc: 'insurance_request_update', args: (f) => ({ p_id: f.id, p_action: 'answered', p: {} }) },
  insurance_asks: { rpc: 'insurance_request_update', args: (f) => ({ p_id: f.id, p_action: 'query', p: { note: f.get('note') } }) },
  insurance_back: { rpc: 'insurance_request_update', check: (f) => (f.get('note') ? null : 'Write why the request is taken back.'), args: (f) => ({ p_id: f.id, p_action: 'withdrawn', p: { note: f.get('note') } }) },
  insurance_said: { rpc: 'insurance_request_update', check: badAmount, args: (f) => ({ p_id: f.id, p_action: 'decided', p: { outcome: f.get('step'), approved_paise: paise(f), note: f.get('note') } }) },
};

export async function stepHere(_prev: DoState, form: FormData): Promise<DoState> {
  const step = STEPS[String(form.get('do') ?? '')]; const id = uuid.safeParse(form.get('id'));
  if (!step || !id.success) return { error: 'Something went wrong. Open the list again.' };
  const get = (k: string) => { const v = text(form.get(k)); if (!v) return null; if (k === 'bed' || k === 'chair') return uuid.safeParse(v).success ? v : null; if (k === 'step' || k === 'to') return word.test(v) ? v : null; return v.slice(0, k === 'text' ? 4000 : 500); };
  const f = { id: id.data, get }; const wrong = step.check?.(f); if (wrong) return { error: wrong };
  const { error } = await createClient().schema('crm').rpc(step.rpc, step.args(f));
  return error ? { error: clean(error.code, error.message) } : { ok: Date.now() };
}

export type AskForm = { payers: { id: string; name: string; kind: string }[]; payer: string | null; amount: number | null };
/** What the request to an insurer starts with: the insurers, the patient's own one, and the cost the family agreed to. */
export async function askForm(caseId: string | null, stayId: string | null): Promise<AskForm | null> {
  const c = uuid.nullable().safeParse(caseId); const st = uuid.nullable().safeParse(stayId); if (!c.success || !st.success) return null;
  const { data, error } = await createClient().schema('crm').rpc('insurance_ask_form', { p_case: c.data, p_stay: st.data });
  return error ? null : (data as AskForm | null);
}

/** Why an operation starts late or is cancelled. */
export async function otReasons(): Promise<Reason[]> {
  const { data } = await createClient().schema('crm').from('ot_reason').select('code, name').eq('active', true).is('deleted_at', null).order('display_order');
  return ((data ?? []) as { code: string; name: string }[]).map((r) => ({ code: r.code, name: r.name, needs_date: false }));
}

export type BedToKeep = { id: string; code: string; ward: string; room: string | null };
/** The beds that are ready, those of the kind the patient asked for first. */
export async function bedsToKeep(caseId: string): Promise<{ room: string | null; beds: BedToKeep[] } | null> {
  const c = uuid.safeParse(caseId); if (!c.success) return null;
  const { data, error } = await createClient().schema('crm').rpc('bed_keep_page', { p_case: c.data });
  const d = data as { room: string | null; beds: BedToKeep[] } | null; return error || !d ? null : { room: d.room, beds: d.beds };
}
