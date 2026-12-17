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
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-1 flex items-center gap-2 text-lg font-semibold">
          <span className="inline-block h-6 w-6 rounded bg-brand" aria-hidden />
          Health1 Connect
        </div>
        <p className="mb-5 text-sm text-slate-600">Staff sign-in</p>
        {notice ? <p className="mb-4 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">{notice}</p> : null}
        <LoginForm next={searchParams.next} />
        <p className="mt-5 text-xs text-slate-500">
          Forgot your PIN? Ask your supervisor for a new PIN link.
        </p>
      </div>
    </div>
  );
}
