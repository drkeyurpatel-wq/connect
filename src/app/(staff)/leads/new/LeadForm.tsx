'use client';

import { useFormState } from 'react-dom';
import { MobileField } from '@/components/line/KnownNumber';
import { fieldClass, Problem, Save } from '@/components/line/pick';
import { addLead, type LeadState } from '../actions';

type Option = { value: string; label: string };
const Label = ({ children, maybe }: { children: React.ReactNode; maybe?: boolean }) => <span className="mb-1 block text-base font-semibold">{children}{maybe ? <> <span className="font-normal text-slate-600">(if known)</span></> : null}</span>;

/** A new enquiry in four fields, for use while the person is on the phone. Everything else can be added later, or never. */
export function LeadForm({ centres, sources, specialities, defaultCentre, start }: { centres: Option[]; sources: Option[]; specialities: Option[]; defaultCentre: string; start: { name: string; mobile: string } }) {
  const [state, action] = useFormState<LeadState, FormData>(addLead, {});
  const pick = (list: Option[]) => list.map((o) => <option key={o.value} value={o.value}>{o.label}</option>);
  return (
    <form action={action} className="mt-6 max-w-2xl space-y-5">
      <MobileField start={start.mobile} use="/people/{id}" verb="Open" />
      <label className="block"><Label>Full name</Label><input name="full_name" required maxLength={120} defaultValue={start.name} autoComplete="off" className={fieldClass} /></label>
      <label className="block"><Label>What do they need?</Label><input name="concern" maxLength={300} autoComplete="off" placeholder="For example: knee pain, wants to see a doctor" className={fieldClass} /></label>
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block"><Label maybe>Speciality</Label><select name="speciality_id" defaultValue="" className={fieldClass}><option value="">Not sure yet</option>{pick(specialities)}</select></label>
        <label className="block"><Label>How did they reach us?</Label><select name="source_code" required defaultValue="INBOUND_CALL" className={fieldClass}>{pick(sources)}</select></label>
      </div>
      <details className="text-base"><summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-teal-800">Centre, language, city, payment</summary>
        <div className="mt-2 grid gap-5 sm:grid-cols-2">
          <label className="block"><Label>Centre</Label><select name="centre_id" required defaultValue={defaultCentre} className={fieldClass}>{pick(centres)}</select></label>
          <label className="block"><Label maybe>Speaks</Label><select name="language" defaultValue="" className={fieldClass}><option value="">Not known</option><option value="gu">Gujarati</option><option value="hi">Hindi</option><option value="en">English</option></select></label>
          <label className="block"><Label maybe>City or town</Label><input name="city" maxLength={80} autoComplete="off" className={fieldClass} /></label>
          <label className="block"><Label maybe>How will they pay?</Label><select name="payer_type" defaultValue="" className={fieldClass}><option value="">Not known</option><option value="cash">Self-pay</option><option value="insurance">Insurance</option><option value="corporate">Company</option><option value="pmjay">PMJAY</option><option value="other_scheme">Other scheme</option></select></label>
        </div></details>
      <Problem error={state.error} />
      <Save wide>Save and continue the call</Save>
    </form>
  );
}
