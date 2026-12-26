'use client';

import { useId, useRef, useState } from 'react';
import { FileSpreadsheet, UploadCloud } from 'lucide-react';
import { cx, Panel, PanelHead } from './ui';

/** A place to drop files on, or to tap and choose them. */
export function DropBox({ name, accept, many, chosen, note, onFiles, need }: { name?: string; accept: string; many?: boolean; /** What stands in it once files are chosen. */ chosen?: React.ReactNode; note: string; onFiles: (files: File[]) => void; need?: boolean }) {
  const input = useRef<HTMLInputElement>(null); const id = useId(); const [over, setOver] = useState(false);
  const drop = (e: React.DragEvent) => { e.preventDefault(); setOver(false); if (!input.current || e.dataTransfer.files.length === 0) return; input.current.files = e.dataTransfer.files; onFiles(Array.from(e.dataTransfer.files)); };
  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop} className={cx('relative flex min-h-24 items-center gap-3 rounded-lg border-2 border-dashed p-4 focus-within:border-brand', over ? 'border-brand bg-teal-50' : 'border-slate-300 bg-slate-50')}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-white text-brand ring-1 ring-line" aria-hidden>{chosen ? <FileSpreadsheet className="h-5 w-5" /> : <UploadCloud className="h-5 w-5" />}</span>
      <div className="min-w-0 flex-1 text-grid"><label htmlFor={id} className="font-semibold text-teal-800 underline-offset-4 hover:underline">{chosen ? (many ? 'Choose other files' : 'Choose another file') : many ? 'Choose the files' : 'Choose the file'}</label>{chosen ? <div className="mt-0.5 break-words text-slate-900">{chosen}</div> : <p className="mt-0.5 text-slate-600"><span>or drop {many ? 'them' : 'it'} here.</span> <span>{note}</span></p>}</div>
      <input ref={input} id={id} type="file" name={name} accept={accept} multiple={many} required={need} onChange={(e) => onFiles(Array.from(e.target.files ?? []))} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
    </div>
  );
}

/** What a sheet holds, read before it is sent. */
export type SheetLook = { ok: true; rows: number; problems: { row: number; why: string }[]; /** Columns that are not used. */ left: string[]; head: string[]; first: string[][] } | { ok: false; reason: string };
const some = (n: number) => n.toLocaleString('en-IN');

/** A sheet is chosen and read on this computer first: how many rows can be used, which cannot and why, and what the first ones look like. Nothing is sent until the button is pressed. */
export function SheetBox({ read, note, onLook }: { read: (text: string) => SheetLook; note: string; onLook: (look: SheetLook | null) => void }) {
  const [file, setFile] = useState<File | null>(null); const [look, setLook] = useState<SheetLook | null>(null);
  const take = async (files: File[]) => {
    const f = files[0] ?? null; setFile(f); setLook(null); onLook(null); if (!f) return;
    const l: SheetLook = !/\.csv$/i.test(f.name) ? { ok: false, reason: 'This is not a CSV file. In Excel, use Save As and pick "CSV UTF-8".' } : read(await f.text());
    setLook(l); onLook(l);
  };
  return (
    <Panel><PanelHead title="The file" />
      <div className="space-y-3 p-3">
        <DropBox name="file" accept=".csv,text/csv" need note={note} onFiles={(f) => void take(f)} chosen={file ? <span data-keep-words>{file.name}, {file.size > 1_000_000 ? `${(file.size / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(file.size / 1000))} KB`}</span> : undefined} />
        <div aria-live="polite" className="space-y-3">
          {look && !look.ok ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-grid font-medium text-red-800">{look.reason}</p> : null}
          {look?.ok ? <p className="text-grid"><b className="font-semibold tabular-nums" data-keep-words>{some(look.rows)}</b> <span>{look.rows === 1 ? 'row can be used.' : 'rows can be used.'}</span>{look.problems.length ? <> <b className="font-semibold tabular-nums text-amber-800" data-keep-words>{some(look.problems.length)}</b> <span className="text-amber-800">{look.problems.length === 1 ? 'cannot and is left out.' : 'cannot and are left out.'}</span></> : null}{look.left.length ? <> <span className="text-slate-600">Not read:</span> <span className="text-slate-600" data-keep-words>{look.left.slice(0, 12).join(', ')}</span></> : null}</p> : null}
        </div>
      </div>
      {look?.ok && look.first.length > 0 ? (
        <div className="relative overflow-x-auto border-t border-line"><table className="w-full text-left text-grid"><caption className="sr-only">The first rows</caption><thead className="bg-slate-50 text-xs text-slate-600"><tr>{look.head.map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-1.5 font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{look.first.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k} className="max-w-56 truncate px-3 py-1.5" data-keep-words>{c}</td>)}</tr>)}</tbody></table></div>) : null}
      {look?.ok && look.problems.length > 0 ? <LeftOut rows={look.problems} /> : null}
    </Panel>
  );
}

/** Rows that were not used, with the reason. The row number is the one of the sheet. */
export function LeftOut({ rows, total }: { rows: { row: number | string; why: string }[]; /** How many there are, when only the first are known. */ total?: number }) {
  const n = total ?? rows.length;
  return (
    <details className="border-t border-line text-grid" open={rows.length <= 5}>
      <summary className="flex min-h-11 cursor-pointer items-center px-3 font-medium text-amber-900 xl:min-h-9"><span data-keep-words>{some(n)}</span>&nbsp;<span>{n === 1 ? 'row is not used' : 'rows are not used'}</span></summary>
      <ul className="max-h-72 divide-y divide-line overflow-y-auto border-t border-line">{rows.slice(0, 200).map((p, i) => <li key={i} className="flex gap-3 px-3 py-1.5"><span className="w-16 shrink-0 text-slate-600"><span>Row</span> <span className="tabular-nums" data-keep-words>{p.row}</span></span><span className="min-w-0">{p.why.charAt(0).toUpperCase() + p.why.slice(1)}</span></li>)}</ul>
      {n > Math.min(rows.length, 200) ? <p className="border-t border-line px-3 py-2 text-xs text-slate-600">Only the first ones are listed.</p> : null}
    </details>
  );
}
