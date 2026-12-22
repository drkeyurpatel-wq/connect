import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createAnonClient } from '@/lib/supabase/anon';
import { normaliseMobile } from '@/lib/format';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const text = (max: number) => z.string().trim().max(max).optional();
const body = z.object({
  full_name: z.string().trim().min(2).max(120),
  mobile: z.string().trim().min(5).max(20),
  source_code: z.string().trim().min(2).max(40),
  centre_code: text(40),
  speciality_code: text(40),
  campaign_code: text(40),
  concern: text(300),
  concern_type: z.enum(['surgical', 'medical', 'health_check', 'other']).optional(),
  payer_type: z.enum(['cash', 'insurance', 'corporate', 'pmjay', 'other_scheme']).optional(),
  language: z.enum(['en', 'gu', 'hi']).optional(),
  city: text(80),
  date_of_birth: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/).optional(),
  kind: z.enum(['form', 'call', 'message', 'click', 'walk_in', 'import', 'manual']).optional(),
  utm_source: text(120), utm_medium: text(120), utm_campaign: text(200), utm_term: text(200), utm_content: text(200),
  click_id_type: z.enum(['gclid', 'fbclid', 'wbraid', 'gbraid', 'msclkid']).optional(),
  click_id: text(300),
  landing_page_url: text(500),
  device: text(40),
  idempotency_key: text(120),
}).strict();

function problem(status: number, code: string, message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: { code, message, ...extra } }, { status });
}

/** POST /api/v1/leads — takes an enquiry from any source. Needs an API key with the scope leads:write. */
export async function POST(request: NextRequest) {
  const auth = request.headers.get('authorization') ?? '';
  const key = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!/^h1c_live_[0-9a-f]{48}$/.test(key)) return problem(401, 'invalid_key', 'Send the API key as: Authorization: Bearer <key>');

  let json: unknown;
  try { json = await request.json(); } catch { return problem(400, 'invalid_json', 'The body must be JSON.'); }
  const parsed = body.safeParse(json);
  if (!parsed.success) {
    return problem(422, 'invalid_body', 'Some fields are missing or not allowed.', {
      fields: parsed.error.issues.map((i) => ({ field: i.path.join('.') || '(body)', problem: i.message })),
    });
  }
  const mobile = normaliseMobile(parsed.data.mobile);
  if (!mobile) return problem(422, 'invalid_body', 'Some fields are missing or not allowed.', { fields: [{ field: 'mobile', problem: 'Not a usable mobile number' }] });

  const delivery = (request.headers.get('idempotency-key') ?? '').trim().slice(0, 120) || null;
  const { data, error } = await createAnonClient().schema('crm').rpc('api_lead_intake', {
    p_key: key, p: { ...parsed.data, mobile }, p_delivery: delivery,
  });
  if (error || !data) return problem(503, 'unavailable', 'Try again in a minute.');

  const result = data as { ok: boolean; status: number; error?: string; lead_id?: string; health1_id?: string; is_repeat_enquiry?: boolean; already_received?: boolean };
  if (!result.ok) {
    if (result.status === 401) return problem(401, 'invalid_key', 'This key is not valid, is switched off, or may not send leads.');
    if (result.status === 422) return problem(422, 'invalid_body', result.error ?? 'The enquiry could not be used.');
    return problem(202, 'stored_for_retry', 'The enquiry is stored and will be processed shortly. Do not send it again.');
  }
  return NextResponse.json(
    { lead_id: result.lead_id, health1_id: result.health1_id, is_repeat_enquiry: Boolean(result.is_repeat_enquiry), already_received: Boolean(result.already_received) },
    { status: result.status },
  );
}
