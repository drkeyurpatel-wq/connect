'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { Foot } from '@/components/hq/Office';
import { LeftOut, SheetBox, type SheetLook } from '@/components/hq/SheetBox';
import { btn, Panel, TWO } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { formatRupees } from '@/lib/format';
import { readPackageSheet } from '@/modules/convert/package-sheet';
import { uploadPrices, type PriceImportState } from './actions';

function read(text: string): SheetLook {
  const r = readPackageSheet(text); if (!r.ok) return r; if (r.rows.length > 2000) return { ok: false, reason: 'Up to 2,000 rows at a time. Split the sheet.' };
  return { ok: true, rows: r.rows.length, problems: r.problems, left: [], head: ['Procedure', 'Speciality', 'Hospital', 'Room', 'Who pays', 'Price'], first: r.rows.slice(0, 5).map((p) => [p.procedure, p.speciality, p.centre, p.room_type, p.payer, formatRupees(Number(p.amount_paise))]) };
}
/** The price list from a sheet, instead of typing each price. */
export function ImportForm({ children }: { children?: React.ReactNode }) {
  const [state, action] = useFormState<PriceImportState, FormData>(uploadPrices, {}); const [look, setLook] = useState<SheetLook | null>(null); const n = look?.ok ? look.rows : 0; const d = state.done; const some = (v: number) => <b className="font-semibold tabular-nums" data-keep-words>{v.toLocaleString('en-IN')}</b>;
  return (
    <form action={action} className={TWO}>
      <div className="min-w-0 space-y-3">
        {d ? <Panel><div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 text-grid"><p className="min-w-0 flex-1 font-medium text-emerald-900">{some(d.prices_added)} <span>{d.prices_added === 1 ? 'price added' : 'prices added'}</span>, {some(d.prices_updated)} <span>changed</span>{d.procedures_added ? <>, {some(d.procedures_added)} <span>{d.procedures_added === 1 ? 'new procedure' : 'new procedures'}</span></> : null}.</p><Link href="/packages" className={btn('plain', 'md')}>See the price list</Link></div>{d.problems.length > 0 ? <LeftOut rows={d.problems} /> : null}</Panel> : null}
        <SheetBox read={read} note="CSV, up to 2,000 prices." onLook={setLook} />
        <Foot save="Load the prices" saving="Loading" error={state.error} off={n === 0}>{n > 0 ? <>{some(n)} <span>{n === 1 ? 'price. The same procedure, hospital, room and payer again changes its price.' : 'prices. The same procedure, hospital, room and payer again changes its price.'}</span></> : 'Choose the file first.'}</Foot>
      </div>
      <aside className="space-y-3">{children}</aside>
    </form>
  );
}
