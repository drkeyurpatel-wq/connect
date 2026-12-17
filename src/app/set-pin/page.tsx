import Link from 'next/link';
import { SetPinForm } from './SetPinForm';

export default function SetPinPage({ searchParams }: { searchParams: { token?: string } }) {
  const token = searchParams.token ?? '';
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-1 flex items-center gap-2 text-lg font-semibold">
          <span className="inline-block h-6 w-6 rounded bg-brand" aria-hidden />
          Health1 Connect
        </div>
        <p className="mb-5 text-sm text-slate-600">Set your PIN</p>
        {token.length >= 10 ? (
          <>
            <SetPinForm token={token} />
            <p className="mt-5 text-xs text-slate-500">
              Pick 6 digits only you know. Do not share your PIN with anyone.
            </p>
          </>
        ) : (
          <>
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
              This link is not complete. Open the full link you were sent, or ask your supervisor for a new one.
            </p>
            <Link href="/login" className="mt-4 inline-block text-sm font-medium text-brand">Go to sign-in</Link>
          </>
        )}
      </div>
    </div>
  );
}
