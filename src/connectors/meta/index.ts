import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Connector, ConnectorHealth } from '../types';
import { clean, leadFromAnswers, type LeadPayload } from '../lead-payload';

// Meta lead forms (Facebook and Instagram). Meta's webhook only says "a lead was created" and gives its id;
// the answers are then read from the Graph API with the page token. Until the page token is set, deliveries
// are stored and wait for a person, and nothing is made up.

const GRAPH = 'https://graph.facebook.com/v21.0';

export type MetaLeadRef = { leadgen_id: string; form_id?: string; page_id?: string; ad_id?: string; created_time?: number };
export type MetaLead = {
  id: string; created_time?: string; ad_id?: string; ad_name?: string; adset_name?: string; campaign_id?: string; campaign_name?: string;
  form_id?: string; platform?: string; is_organic?: boolean; field_data: { name: string; values: string[] }[];
};

/** Checks Meta's X-Hub-Signature-256 header against the raw body. */
export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string | undefined): boolean {
  if (!appSecret || !header?.startsWith('sha256=')) return false;
  const want = Buffer.from(createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex'), 'utf8');
  const got = Buffer.from(header.slice(7).trim().toLowerCase(), 'utf8');
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Picks the lead ids out of a webhook body. One delivery can carry several. */
export function metaLeadRefs(body: unknown): MetaLeadRef[] {
  const entries = (body as { entry?: { changes?: { field?: string; value?: Record<string, unknown> }[] }[] })?.entry ?? [];
  const out: MetaLeadRef[] = [];
  for (const entry of entries) {
    for (const change of entry.changes ?? []) {
      const id = change.field === 'leadgen' ? clean(change.value?.leadgen_id, 60) : undefined;
      if (id && /^[0-9]+$/.test(id)) {
        out.push({
          leadgen_id: id, form_id: clean(change.value?.form_id, 60), page_id: clean(change.value?.page_id, 60),
          ad_id: clean(change.value?.ad_id, 60), created_time: typeof change.value?.created_time === 'number' ? change.value.created_time : undefined,
        });
      }
    }
  }
  return out;
}

/** Turns a lead read from the Graph API into an enquiry. */
export function metaLeadToPayload(lead: MetaLead): { lead: LeadPayload } | { problem: string } {
  const answers: Record<string, string> = {};
  for (const f of lead.field_data ?? []) answers[f.name.toLowerCase()] = (f.values ?? []).join(', ');
  return leadFromAnswers(answers, {
    source_code: 'META_LEAD_FORM', kind: 'form',
    utm_source: lead.platform === 'ig' ? 'instagram' : 'facebook', utm_medium: lead.is_organic ? 'organic' : 'paid',
    utm_campaign: clean(lead.campaign_name ?? lead.campaign_id, 200), utm_content: clean(lead.ad_name ?? lead.ad_id, 200),
    raw: { meta_lead_id: lead.id, form_id: lead.form_id, ad_id: lead.ad_id, campaign_id: lead.campaign_id },
  });
}

/** Reads one lead's answers from Meta. Returns a reason when it cannot. */
export async function fetchMetaLead(leadgenId: string, pageToken: string | undefined): Promise<{ lead: MetaLead } | { problem: string; retry: boolean }> {
  if (!pageToken) return { problem: 'The Meta page token is not set yet, so the answers could not be read', retry: false };
  try {
    const url = `${GRAPH}/${leadgenId}?fields=id,created_time,ad_id,ad_name,adset_name,campaign_id,campaign_name,form_id,platform,is_organic,field_data`;
    const res = await fetch(url, { headers: { authorization: `Bearer ${pageToken}` }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { problem: `Meta answered ${res.status} when asked for the lead`, retry: res.status >= 500 || res.status === 429 };
    return { lead: (await res.json()) as MetaLead };
  } catch {
    return { problem: 'Meta could not be reached', retry: true };
  }
}

/** A made-up lead in Meta's own shape, for tests and practice. */
export const sampleMetaLead: MetaLead = {
  id: '1234567890123456', created_time: '2026-12-19T09:30:00+0000', ad_id: '2385000000001', ad_name: 'Knee pain video A',
  adset_name: 'Ahmedabad 40+', campaign_id: '2385000000000', campaign_name: 'Joint care December', form_id: '998877665544', platform: 'fb', is_organic: false,
  field_data: [
    { name: 'full_name', values: ['Test Patient'] }, { name: 'phone_number', values: ['+919000000055'] },
    { name: 'city', values: ['Ahmedabad'] }, { name: 'preferred_centre', values: ['Shilaj'] },
    { name: 'what_is_troubling_you', values: ['Knee pain while climbing stairs'] },
  ],
};

export const metaConnector: Connector<MetaLead, never> = {
  name: 'meta',
  async handleInbound(lead) {
    const mapped = metaLeadToPayload(lead);
    if ('problem' in mapped) return { ok: false, retry: false, reason: mapped.problem };
    return {
      ok: true,
      events: [{ name: 'touch.recorded', subjectType: 'lead', subjectRef: `meta:${lead.id}`, occurredAt: lead.created_time ?? new Date().toISOString(),
        idempotencyKey: `meta:${lead.id}`, payload: mapped.lead as unknown as Record<string, unknown> }],
    };
  },
  async send() {
    // Sending stage names back to Meta (offline conversions) comes with the ads manager in Phase 5.
    return { ok: false, retry: false, reason: 'Nothing is sent to Meta yet' };
  },
  async healthCheck(): Promise<ConnectorHealth> {
    const ready = Boolean(process.env.META_LEADS_APP_SECRET && process.env.META_LEADS_VERIFY_TOKEN && process.env.META_PAGE_ACCESS_TOKEN && process.env.WEBHOOK_INTAKE_API_KEY);
    return { ok: ready, stub: !ready, checkedAt: new Date().toISOString(), detail: ready ? 'Keys are set' : 'One or more Meta keys are not set; deliveries will wait for a person' };
  },
};
