'use client';

import { useState } from 'react';
import { KIND_OF_TAG } from '@/lib/feedback';
import { G_CATEGORY, G_SEVERITY, G_SEVERITY_HELP } from '@/lib/grievance';
import { Pills } from './step-parts';

/** What the grievance register needs to know, already filled from what the patient ticked. The time limit follows from how serious it is. */
export function RegisterFields({ codes }: { codes: string[] }) {
  const [kind, setKind] = useState(KIND_OF_TAG[codes[0] ?? ''] ?? ''); const [severity, setSeverity] = useState('minor');
  return (
    <div className="space-y-3"><input type="hidden" hidden name="needs_kind" value="yes" /><input type="hidden" hidden name="category" value={kind} /><input type="hidden" hidden name="severity" value={severity} />
      <Pills label="What is it about?" options={G_CATEGORY} value={kind} onPick={setKind} />
      <div><Pills label="How serious is it?" options={G_SEVERITY} value={severity} onPick={setSeverity} /><p className="mt-1 text-xs text-slate-600">{G_SEVERITY_HELP[severity]}</p></div></div>
  );
}
