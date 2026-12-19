import { NextResponse, type NextRequest } from 'next/server';
import { createHash } from 'node:crypto';
import { createAnonClient } from '@/lib/supabase/anon';
import { verifyHmac } from '@/lib/webhook-verify';
import { readWhatsAppDelivery } from '@/connectors/whatsapp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** A message from a patient, or a delivery report, from the WhatsApp provider. Signature checked, stored, then processed. */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  const key = process.env.WEBHOOK_INTAKE_API_KEY;
  const secret = process.env.AISENSY_WEBHOOK_SECRET;
  if (!key || !secret) return NextResponse.json({ error: 'not_configured' }, { status: 503 });
  let ok = false;
  try { ok = verifyHmac(raw, request.headers.get('x-aisensy-signature'), secret); } catch { ok = false; }
  if (!ok) return NextResponse.json({ error: 'bad_signature' }, { status: 401 });

  let body: unknown;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }
  const read = readWhatsAppDelivery(body);
  if ('problem' in read) return NextResponse.json({ received: true, skipped: read.problem });
  const id = 'message' in read ? read.message.provider_message_id : `${read.status.provider_message_id}:${read.status.status}`;
  const delivery = id ?? createHash('sha256').update(raw).digest('hex');
  const { data, error } = await createAnonClient().schema('crm').rpc('api_whatsapp_inbound', {
    p_key: key, p_delivery: delivery.slice(0, 200), p_raw: raw,
    p_message: 'message' in read ? read.message : null, p_status: 'status' in read ? read.status : null,
  });
  if (error || !data || (data as { status?: number }).status === 401) return NextResponse.json({ error: 'try_again' }, { status: 503 });
  return NextResponse.json({ received: true });
}
