import { SignInFrame } from '@/components/shared/SignInFrame';
import { LoginForm } from './LoginForm';

const NOTICES: Record<string, string> = {
  idle: 'You were signed out because the screen was not used for a while. Sign in again.',
  pin: 'Your PIN is set. Sign in with your mobile number and the new PIN.',
  out: 'You are signed out.',
  staff: 'This login is not on the Health1 staff list. Ask your supervisor.',
};

export default function LoginPage({ searchParams }: { searchParams: { next?: string; notice?: string } }) {
  const notice = searchParams.notice ? NOTICES[searchParams.notice] : undefined;
  return (
    <SignInFrame title="Sign in to Health1 Connect" intro="For hospital staff: your work list, patients and boards.">
      {notice ? <p className="mb-4 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">{notice}</p> : null}
      <LoginForm next={searchParams.next} />
      <p className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
        First time? Open the PIN link your supervisor sent you and set a 6-digit PIN. Forgot your PIN? Ask your supervisor for a new link.
      </p>
    </SignInFrame>
  );
}
