import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { Panel, PanelHead } from '@/components/hq/ui';
import { requireStaff } from '@/lib/staff';
import { ImportForm } from './ImportForm';

const COLUMNS: [name: string, more: string, need?: boolean][] = [
  ['Procedure', 'for example Total knee replacement', true], ['Room type', 'General ward, Twin sharing, Single', true], ['Who pays', 'Self-pay, Insurance, Corporate, PMJAY or Scheme', true], ['Price', 'in rupees, for example 2,25,000', true],
  ['Speciality', 'as in Settings, for example Orthopedics'], ['Centre', 'Shilaj, Vastral and so on, or All'], ['Stay days', 'how long the stay usually is'], ['Includes, Excludes, Note', 'in your own words'],
];
/** Load the price list from a sheet instead of typing each price. */
export default async function ImportPricesPage() {
  const { permissions } = await requireStaff(); if (!permissions.has('masters.manage')) notFound();
  return (
    <>
      <SubHead back="Package prices" backTo="/packages" title="Load prices from a sheet" />
      <ImportForm>
        <Panel><PanelHead title="Columns of the sheet" /><dl className="divide-y divide-line text-grid">{COLUMNS.map(([name, more, need]) => <div key={name} className="px-3 py-1.5"><dt className="font-medium">{name}{need ? <span className="ml-1.5 text-xs font-normal text-slate-600">needed</span> : null}</dt><dd className="text-xs text-slate-600">{more}</dd></div>)}</dl></Panel>
        <Panel><PanelHead title="Good to know" /><ul className="space-y-1.5 p-3 text-grid text-slate-700"><li>One row for each price. The first row names the columns.</li><li>In Excel, use Save As and pick “CSV UTF-8”.</li><li>Nothing is doubled when the sheet is loaded again.</li></ul></Panel>
      </ImportForm>
    </>
  );
}
