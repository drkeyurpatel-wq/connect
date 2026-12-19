import { NextResponse, type NextRequest } from 'next/server';
import { createAnonClient } from '@/lib/supabase/anon';
import { googleLeadToPayload, verifyGoogleKey, type GoogleLeadBody } from '@/connectors/google-ads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** A lead was sent from a Google Ads lead form. The shared key is checked, the body is stored, then the lead is made. */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  const key = process.env.WEBHOOK_INTAKE_API_KEY;
  if (!key || !process.env.GOOGLE_LEADS_VERIFY_TOKEN) return NextResponse.json({ error: 'not_configured' }, { status: 503 });
  let body: GoogleLeadBody;
  try { body = JSON.parse(raw) as GoogleLeadBody; } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || !verifyGoogleKey(body, process.env.GOOGLE_LEADS_VERIFY_TOKEN)) {
    return NextResponse.json({ error: 'bad_key' }, { status: 401 });
  }
  const leadId = typeof body.lead_id === 'string' ? body.lead_id.trim().slice(0, 120) : '';
  if (!leadId) return NextResponse.json({ error: 'no_lead_id' }, { status: 422 });

  const mapped = googleLeadToPayload(body);
  // The shared key is ours; it is not kept with the stored body.
  const stored = JSON.stringify({ ...body, google_key: undefined });
  const { data, error } = await createAnonClient().schema('crm').rpc('api_webhook_lead', {
    p_key: key, p_connector: 'google-ads', p_delivery: leadId, p_signature_ok: true,
    p_headers: { form_id: body.form_id ?? null, campaign_id: body.campaign_id ?? null, is_test: Boolean(body.is_test) },
    p_raw: stored, p_lead: 'lead' in mapped ? mapped.lead : null, p_note: 'problem' in mapped ? mapped.problem : null,
  });
  if (error || !data || (data as { status?: number }).status === 401) return NextResponse.json({ error: 'try_again' }, { status: 503 });
  return NextResponse.json({ received: true });
}
