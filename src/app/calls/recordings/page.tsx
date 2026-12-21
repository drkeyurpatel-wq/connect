import Link from 'next/link';
import { requireStaff } from '@/lib/staff';
import { StaffShell } from '@/components/staff/StaffShell';
import { BatchUpload } from './BatchUpload';

/** Upload of a day's call recordings in one go. */
export default async function RecordingsPage() {
  const { profile, role, permissions } = await requireStaff();
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/calls" className="text-sm font-medium text-brand">← Calls</Link>
      <h1 className="mt-2 text-xl font-semibold">Upload recordings</h1>
      {!permissions.has('call.import') ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot add recordings. Ask the call centre head.</p>
      ) : (
        <>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">
            <li>Upload the call log first, so the calls are in the list.</li>
            <li>Choose the recording files. Each file name must contain the call id from the phone system, as in the call log.</li>
            <li>Files that match no call are listed and skipped. A call takes one recording.</li>
          </ol>
          <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4"><BatchUpload /></div>
          <p className="mt-3 text-xs text-slate-500">Recordings are kept in a private store. Only people who may see a call can play its recording, and every play is written to the log.</p>
        </>
      )}
    </StaffShell>
  );
}
