import Link from '@/components/shared/Link';
import { requireStaff } from '@/lib/staff';
import { StaffShell } from '@/components/staff/StaffShell';
import { ImportForm } from './ImportForm';

/** Load the price list from a sheet instead of typing each price. */
export default async function ImportPricesPage() {
  const { profile, role, permissions } = await requireStaff();
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/packages" className="text-sm font-medium text-brand">‹ Package prices</Link>
      <h1 className="mt-2 page-title">Load prices from a sheet</h1>
      {!permissions.has('masters.manage') ? <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot change prices.</p> : (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <section className="card p-4"><ImportForm /></section>
          <section className="card p-4 text-sm text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">How to make the sheet</h2>
            <p className="mt-1">One row per price. The first row names the columns:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li><b>Procedure</b> (needed), for example Total knee replacement</li>
              <li><b>Speciality</b>, as in Settings, for example Orthopedics</li>
              <li><b>Centre</b>: Shilaj, Vastral and so on, or <b>All</b> for every centre</li>
              <li><b>Room type</b> (needed), for example General ward, Twin sharing, Single</li>
              <li><b>Who pays</b> (needed): Self-pay, Insurance, Corporate, PMJAY or Scheme</li>
              <li><b>Price</b> (needed), in rupees, for example 2,25,000</li>
              <li><b>Stay days</b>, <b>Includes</b>, <b>Excludes</b>, <b>Note</b></li>
            </ul>
            <p className="mt-2">In Excel, use Save As and pick “CSV UTF-8”. Loading the same procedure, centre, room and payer again changes its price; nothing is doubled.</p>
          </section>
        </div>
      )}
    </StaffShell>
  );
}
