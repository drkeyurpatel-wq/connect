'use client';

import { useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS, GRID, METRIC, SERIES, dayLabel, type DayRow } from '@/lib/chart';

type Key = keyof Omit<DayRow, 'day'>;

/** Daily lines for a few measures, with a legend, a crosshair tooltip, end values and a table view. */
export function TrendChart({ rows, keys, title, note }: { rows: DayRow[]; keys: Key[]; title: string; note?: string }) {
  const [table, setTable] = useState(false);
  const totals = keys.map((k) => rows.reduce((s, r) => s + Number(r[k] ?? 0), 0));
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 px-5 py-4">
        <div><h3 className="text-sm font-semibold text-slate-900">{title}</h3>{note ? <p className="text-xs text-slate-500">{note}</p> : null}</div>
        <button type="button" onClick={() => setTable((v) => !v)} className="h-8 rounded-md border border-slate-300 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50">{table ? 'Show chart' : 'Show as table'}</button>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 px-5 pt-3 text-xs text-slate-700">
        {keys.map((k, i) => <li key={k} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: SERIES[i] }} aria-hidden />{METRIC[k]}<span className="font-semibold tabular-nums text-slate-900">{totals[i]}</span></li>)}
      </ul>
      {table ? (
        <div className="max-h-72 overflow-auto px-5 py-3">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="sticky top-0 bg-white"><tr><th className="py-1 pr-3 font-medium text-slate-500">Day</th>{keys.map((k) => <th key={k} className="py-1 pr-3 font-medium text-slate-500">{METRIC[k]}</th>)}</tr></thead>
            <tbody>{[...rows].reverse().map((r) => <tr key={r.day} className="border-t border-slate-100"><td className="py-1 pr-3">{dayLabel(r.day)}</td>{keys.map((k) => <td key={k} className="py-1 pr-3">{r[k]}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div className="h-60 px-2 pb-3 pt-2" role="img" aria-label={`${title}: ${keys.map((k, i) => `${METRIC[k]} ${totals[i]}`).join(', ')}`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 10, right: 16, bottom: 0, left: -12 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="day" tickFormatter={dayLabel} tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={24} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={false} width={40} />
              <Tooltip labelFormatter={(d) => dayLabel(String(d))} formatter={(v, name) => [v as number, METRIC[name as Key]]}
                contentStyle={{ borderRadius: 8, border: `1px solid ${GRID}`, fontSize: 12 }} cursor={{ stroke: AXIS, strokeWidth: 1 }} />
              {keys.map((k, i) => <Line key={k} type="monotone" dataKey={k} stroke={SERIES[i]} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} isAnimationActive={false} />)}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
