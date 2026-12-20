import { EnquiryForm } from './EnquiryForm';

export const metadata = { title: 'Health1 Hospitals: ask us to call you' };

/** The public enquiry page a QR code or short link opens. No sign-in. */
export default function EnquirePage({ params }: { params: { code: string } }) {
  const code = /^[a-z0-9]{4,12}$/i.test(params.code) ? params.code.toLowerCase() : '';
  return (
    <main className="mx-auto min-h-screen max-w-md bg-white px-5 py-8">
      <p className="text-2xl font-semibold text-brand">Health1 Hospitals</p>
      <h1 className="mt-4 text-xl font-semibold">Ask us to call you</h1>
      <p className="mt-1 text-base text-slate-700">Leave your name and number. Our team will call you back.</p>
      <div className="mt-6">
        {code ? <EnquiryForm code={code} /> : <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-base text-amber-900">This link is not complete. Please scan the code again, or call Health1.</p>}
      </div>
    </main>
  );
}
