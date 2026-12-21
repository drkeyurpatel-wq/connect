import { NextResponse } from 'next/server';
import { createAnonClient } from '@/lib/supabase/anon';
import { createServiceClient } from '@/lib/supabase/service';

export const dynamic = 'force-dynamic';

function sorry(token: string) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Health1 Hospitals</title></head>
<body style="font-family:system-ui,sans-serif;max-width:28rem;margin:2rem auto;padding:0 1rem;font-size:1.1rem;line-height:1.5">
<p style="font-size:1.5rem;font-weight:600;color:#0f766e">Health1 Hospitals</p>
<p>This document could not be opened just now. Please try again in a few minutes, or call the hospital.</p>
<p><a href="/d/${token}" style="color:#0f766e;font-weight:600">Back to your documents</a></p></body></html>`;
  return new NextResponse(html, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

/**
 * Opens one shared document from the patient's link. The database checks the link and the document and writes that
 * it was opened; only then is a two-minute link to the file made. The private store is reached with the server key,
 * which is used here and nowhere near the browser.
 */
export async function GET(_request: Request, { params }: { params: { token: string; doc: string } }) {
  if (!/^[0-9a-f]{36}$/.test(params.token) || !/^[0-9a-f-]{36}$/i.test(params.doc)) return new NextResponse('Not found', { status: 404 });
  const { data: path, error } = await createAnonClient().schema('crm').rpc('api_document_fetch', { p_token: params.token, p_document: params.doc });
  if (error || !path) return sorry(params.token);
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return sorry(params.token);
  const { data: signed } = await createServiceClient().storage.from('patient-documents').createSignedUrl(path as string, 120);
  if (!signed?.signedUrl) return sorry(params.token);
  return NextResponse.redirect(signed.signedUrl, { status: 302, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
