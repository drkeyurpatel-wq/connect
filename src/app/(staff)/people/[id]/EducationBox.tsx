import { createClient } from '@/lib/supabase/server';
import { formatDateTimeIST } from '@/lib/format';
import { EDU_KIND, EDU_STAGE, STAGE_ORDER } from '@/lib/education';
import { EducationForm } from './EducationForm';

type Item = { id: string; title: string; kind: string; stage: string; speciality_id: string | null; reviewed: boolean; display_order: number; centre_id: string | null };

/** Patient 360: send leaflets and videos, with the ones for the patient's own speciality and stage ticked; and what was sent before. */
export async function EducationBox({ personId, centreId, language, canSend }: { personId: string; centreId: string; language: string; canSend: boolean }) {
  const crm = createClient().schema('crm');
  const [it, sent, ap, adm] = await Promise.all([
    crm.from('education_item').select('id, title, kind, stage, speciality_id, reviewed, display_order, centre_id').eq('active', true).is('deleted_at', null).order('display_order').limit(1000),
    crm.from('education_link').select('id, item_ids, uses, created_at, language').eq('person_id', personId).order('created_at', { ascending: false }).limit(5),
    crm.from('appointment').select('speciality_id').eq('person_id', personId).is('deleted_at', null).order('slot_start', { ascending: false }).limit(1).maybeSingle(),
    crm.from('admission').select('discharged_at').eq('person_id', personId).is('deleted_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const items = ((it.data ?? []) as Item[]).filter((i) => !i.centre_id || i.centre_id === centreId);
  const links = (sent.data ?? []) as { id: string; item_ids: string[]; uses: number; created_at: string; language: string }[];
  if (items.length === 0 && links.length === 0) return null;
  const spec = (ap.data as { speciality_id: string | null } | null)?.speciality_id ?? null;
  const a = adm.data as { discharged_at: string | null } | null;
  const stageNow = a ? (a.discharged_at ? 'after_discharge' : 'after_surgery') : 'before_visit';
  const sorted = [...items].sort((x, y) => STAGE_ORDER.indexOf(x.stage) - STAGE_ORDER.indexOf(y.stage) || x.display_order - y.display_order);
  const titles = new Map(items.map((i) => [i.id, i.title]));
  return (
    <section className="card p-4">
      <h2 className="text-base font-semibold">Leaflets and videos</h2>
      {canSend && sorted.length ? (
        <div className="mt-2">
          <EducationForm personId={personId} language={['en', 'gu', 'hi'].includes(language) ? language : 'gu'} items={sorted.map((i) => ({
            id: i.id, title: i.title, kind: i.kind, kindLabel: EDU_KIND[i.kind] ?? i.kind, stageLabel: EDU_STAGE[i.stage] ?? i.stage, reviewed: i.reviewed,
            suggested: i.stage === stageNow && (!i.speciality_id || i.speciality_id === spec),
          }))} />
        </div>
      ) : null}
      {links.length ? (
        <div className="mt-4">
          <h3 className="text-sm font-semibold">Sent before</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {links.map((l) => (
              <li key={l.id}><span className="text-slate-700">{formatDateTimeIST(l.created_at)}: {l.item_ids.map((x) => titles.get(x) ?? 'a leaflet').join(', ')}</span>
                <span className="text-slate-500"> · <span>{`opened ${l.uses} time${l.uses === 1 ? '' : 's'}`}</span></span></li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
