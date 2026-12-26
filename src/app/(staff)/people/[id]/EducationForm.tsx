'use client';

import { useState } from 'react';
import { Act, Go, Pills } from '@/components/hq/step-parts';
import { Chip } from '@/components/hq/ui';
import { ShowOnce } from '@/components/line/ShowOnce';
import { linkAsk } from '@/lib/stay-links';
import { sendEducation, type EduState } from '../education-actions';

type Item = { id: string; title: string; kind: string; stageLabel: string; kindLabel: string; reviewed: boolean; suggested: boolean }; const LANGS = { gu: 'ગુજરાતી', hi: 'हिंदी', en: 'English' };
function Line({ i, on, onTick }: { i: Item; on: boolean; onTick: () => void }) {
  return <li><label className="flex min-h-11 cursor-pointer items-start gap-2.5 px-3 py-1.5 text-grid hover:bg-slate-50 xl:min-h-9"><input type="checkbox" name="item" value={i.id} checked={on} onChange={onTick} className="mt-0.5 h-5 w-5 shrink-0 accent-teal-700 xl:h-4 xl:w-4" /><span className="min-w-0 flex-1"><span className="block font-medium" data-keep-words>{i.title}</span><span className="block text-xs text-slate-600"><span>{i.kindLabel}</span>, <span>{i.stageLabel}</span></span></span>{i.reviewed ? null : <Chip tone="warn">Not checked by a doctor yet</Chip>}</label></li>;
}
/** Leaflets and videos to send: the ones that fit the patient now are ticked, the others stand folded below. */
export function EducationForm({ personId, items, language, phone }: { personId: string; items: Item[]; language: string; phone: string | null }) {
  const fit = items.filter((i) => i.suggested); const rest = items.filter((i) => !i.suggested); const [on, setOn] = useState<string[]>(fit.map((i) => i.id)); const [lang, setLang] = useState(language); const tick = (id: string) => setOn((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  return (
    <Act<EduState> action={sendEducation} fields={{ person: personId, language: lang }}>{(s) => <>
      {fit.length > 0 ? <><p className="bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">Fits this patient now</p><ul className="divide-y divide-line">{fit.map((i) => <Line key={i.id} i={i} on={on.includes(i.id)} onTick={() => tick(i.id)} />)}</ul></> : null}
      {rest.length > 0 ? <details className="border-t border-line" open={fit.length === 0}><summary className="flex min-h-11 cursor-pointer items-center px-3 text-grid font-medium text-teal-800 xl:min-h-9"><span>{fit.length > 0 ? 'Others in the library' : 'In the library'}</span>&nbsp;<span className="font-normal text-slate-600" data-keep-words>({rest.length})</span></summary><ul className="max-h-80 divide-y divide-line overflow-y-auto border-t border-line">{rest.map((i) => <Line key={i.id} i={i} on={on.includes(i.id)} onTick={() => tick(i.id)} />)}</ul></details> : null}
      <div className="space-y-3 border-t border-line p-3"><Pills label="Language" options={LANGS} value={lang} onPick={setLang} />
        {s.url && s.qr ? <ShowOnce url={s.url} qr={s.qr} send={{ phone, text: linkAsk(lang, 'education', s.url) }}>It works for six months and is shown only now: let the patient scan it, or send it.</ShowOnce> : null}
        {on.length > 0 ? <Go kind={s.url ? 'plain' : 'main'}>{on.length === 1 ? 'Make a link with this one' : 'Make a link with these'}</Go> : <p className="text-grid text-slate-600">Tick what the patient should read or watch.</p>}</div></>}
    </Act>
  );
}
