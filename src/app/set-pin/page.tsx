import { SignInFrame } from '@/components/shared/SignInFrame';
import Link from '@/components/shared/Link';
import { SetPinForm } from './SetPinForm';

export default function SetPinPage({ searchParams }: { searchParams: { token?: string } }) {
  const token = searchParams.token ?? '';
  return (
    <SignInFrame title="Set your PIN" intro="Pick a 6-digit PIN to sign in to Health1 Connect.">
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
    </SignInFrame>
  );
}
