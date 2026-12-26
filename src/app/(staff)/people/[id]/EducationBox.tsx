import { Panel, PanelHead } from '@/components/hq/ui';
import { clock, dayMonth } from '@/lib/due';
import { EDU_KIND, EDU_STAGE, STAGE_ORDER } from '@/lib/education';
import { createClient } from '@/lib/supabase/server';
import { EducationForm } from './EducationForm';

type Item = { id: string; title: string; kind: string; stage: string; speciality_id: string | null; reviewed: boolean; display_order: number; centre_id: string | null }; type Sent = { id: string; item_ids: string[]; uses: number; created_at: string; language: string };
/** Leaflets and videos on the chart: the ones for the patient's own speciality and stage ticked, and what was sent before. */
export async function EducationBox({ personId, centreId, language, canSend, phone }: { personId: string; centreId: string; language: string; canSend: boolean; phone: string | null }) {
  const crm = createClient().schema('crm');
  const [it, sent, ap, adm] = await Promise.all([
    crm.from('education_item').select('id, title, kind, stage, speciality_id, reviewed, display_order, centre_id').eq('active', true).is('deleted_at', null).order('display_order').limit(1000),
    crm.from('education_link').select('id, item_ids, uses, created_at, language').eq('person_id', personId).order('created_at', { ascending: false }).limit(5),
    crm.from('appointment').select('speciality_id').eq('person_id', personId).is('deleted_at', null).order('slot_start', { ascending: false }).limit(1).maybeSingle(),
    crm.from('admission').select('discharged_at').eq('person_id', personId).is('deleted_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle()]);
  const items = ((it.data ?? []) as Item[]).filter((i) => !i.centre_id || i.centre_id === centreId); const links = (sent.data ?? []) as Sent[]; if (items.length === 0 && links.length === 0) return null;
  const spec = (ap.data as { speciality_id: string | null } | null)?.speciality_id ?? null; const a = adm.data as { discharged_at: string | null } | null; const now = a ? (a.discharged_at ? 'after_discharge' : 'after_surgery') : 'before_visit';
  const sorted = [...items].sort((x, y) => STAGE_ORDER.indexOf(x.stage) - STAGE_ORDER.indexOf(y.stage) || x.display_order - y.display_order); const titles = new Map(items.map((i) => [i.id, i.title]));
  return (
    <div className="space-y-3">
      {canSend && sorted.length ? <Panel><PanelHead title="Leaflets and videos" /><EducationForm personId={personId} phone={phone} language={['en', 'gu', 'hi'].includes(language) ? language : 'gu'} items={sorted.map((i) => ({ id: i.id, title: i.title, kind: i.kind, kindLabel: EDU_KIND[i.kind] ?? i.kind, stageLabel: EDU_STAGE[i.stage] ?? i.stage, reviewed: i.reviewed, suggested: i.stage === now && (!i.speciality_id || i.speciality_id === spec) }))} /></Panel> : null}
      {links.length ? <Panel><PanelHead title="Leaflets sent before" /><ul className="divide-y divide-line text-grid">{links.map((l) => <li key={l.id} className="flex flex-wrap items-baseline gap-x-3 px-3 py-1.5"><span className="w-[118px] shrink-0 tabular-nums text-slate-600" data-keep-words>{dayMonth(l.created_at)}, {clock(l.created_at)}</span><span className="min-w-0 flex-1 basis-44" data-keep-words>{l.item_ids.map((x) => titles.get(x)).filter(Boolean).join(', ') || '-'}</span><span className="shrink-0 text-xs text-slate-600">{l.uses > 0 ? <><span>opened</span> <span data-keep-words>{l.uses}</span> <span>{l.uses === 1 ? 'time' : 'times'}</span></> : <span>not opened yet</span>}</span></li>)}</ul></Panel> : null}
    </div>
  );
}
