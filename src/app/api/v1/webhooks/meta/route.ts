import { NextResponse, type NextRequest } from 'next/server';
import { createAnonClient } from '@/lib/supabase/anon';
import { fetchMetaLead, metaLeadRefs, metaLeadToPayload, verifyMetaSignature } from '@/connectors/meta';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Meta calls this once, when the webhook is set up, to check that we own the address. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const token = process.env.META_LEADS_VERIFY_TOKEN;
  if (token && q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === token) {
    return new NextResponse(q.get('hub.challenge') ?? '', { status: 200, headers: { 'content-type': 'text/plain' } });
  }
  return new NextResponse('Forbidden', { status: 403 });
}

/** A lead was created on a Meta lead form. The signature is checked, the body is stored, then the lead is made. */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  const key = process.env.WEBHOOK_INTAKE_API_KEY;
  if (!key || !process.env.META_LEADS_APP_SECRET) return NextResponse.json({ error: 'not_configured' }, { status: 503 });
  const signatureOk = verifyMetaSignature(raw, request.headers.get('x-hub-signature-256'), process.env.META_LEADS_APP_SECRET);
  if (!signatureOk) return NextResponse.json({ error: 'bad_signature' }, { status: 401 });

  let body: unknown;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }
  const refs = metaLeadRefs(body);
  const crm = createAnonClient().schema('crm');
  let retry = false;
  for (const ref of refs.slice(0, 50)) {
    const fetched = await fetchMetaLead(ref.leadgen_id, process.env.META_PAGE_ACCESS_TOKEN);
    if ('problem' in fetched && fetched.retry) { retry = true; continue; }
    const mapped = 'lead' in fetched ? metaLeadToPayload(fetched.lead) : { problem: fetched.problem };
    const { data, error } = await crm.rpc('api_webhook_lead', {
      p_key: key, p_connector: 'meta', p_delivery: ref.leadgen_id, p_signature_ok: true,
      p_headers: { form_id: ref.form_id ?? null, page_id: ref.page_id ?? null, ad_id: ref.ad_id ?? null },
      p_raw: 'lead' in fetched ? JSON.stringify({ webhook: ref, lead: fetched.lead }) : JSON.stringify({ webhook: ref }),
      p_lead: 'lead' in mapped ? mapped.lead : null, p_note: 'problem' in mapped ? mapped.problem : null,
    });
    if (error || !data || (data as { status?: number }).status === 401) retry = true;
  }
  // A non-200 answer makes Meta send the delivery again later; leads already stored are not made twice.
  return retry ? NextResponse.json({ error: 'try_again' }, { status: 503 }) : NextResponse.json({ received: refs.length });
}
