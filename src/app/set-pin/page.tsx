import { BrandMark } from '@/components/shared/BrandMark';
import Link from 'next/link';
import { SetPinForm } from './SetPinForm';

export default function SetPinPage({ searchParams }: { searchParams: { token?: string } }) {
  const token = searchParams.token ?? '';
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f4f7f6] p-4">
      <div className="w-full max-w-sm card p-6 shadow-sm">
        <div className="mb-2"><BrandMark /></div>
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
