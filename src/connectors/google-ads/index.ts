import { timingSafeEqual } from 'node:crypto';
import type { Connector, ConnectorHealth } from '../types';
import { clean, leadFromAnswers, type LeadPayload } from '../lead-payload';

// Google Ads lead forms. Google posts the answers themselves, with a shared key in the body that we set
// in the lead form's webhook settings.

export type GoogleLeadBody = {
  lead_id?: string; google_key?: string; form_id?: number | string; campaign_id?: number | string; adgroup_id?: number | string;
  creative_id?: number | string; gcl_id?: string; is_test?: boolean; api_version?: string;
  user_column_data?: { column_id?: string; column_name?: string; string_value?: string }[];
};

/** Checks the shared key Google sends in the body. */
export function verifyGoogleKey(body: GoogleLeadBody, expected: string | undefined): boolean {
  if (!expected || typeof body.google_key !== 'string') return false;
  const a = Buffer.from(body.google_key, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Turns a Google lead-form delivery into an enquiry. A test lead from Google becomes a practice record. */
export function googleLeadToPayload(body: GoogleLeadBody): { lead: LeadPayload } | { problem: string } {
  const answers: Record<string, string> = {};
  for (const c of body.user_column_data ?? []) {
    const key = (c.column_id ?? c.column_name ?? '').toLowerCase().replace(/\s+/g, '_');
    if (key && typeof c.string_value === 'string') answers[key] = c.string_value;
  }
  return leadFromAnswers(answers, {
    source_code: 'GOOGLE_LEAD_FORM', kind: 'form', utm_source: 'google', utm_medium: 'paid',
    utm_campaign: clean(body.campaign_id, 200), utm_content: clean(body.creative_id, 200),
    ...(clean(body.gcl_id, 300) ? { click_id_type: 'gclid' as const, click_id: clean(body.gcl_id, 300) } : {}),
    ...(body.is_test ? { is_training: true } : {}),
    raw: { google_lead_id: body.lead_id, form_id: body.form_id, campaign_id: body.campaign_id, adgroup_id: body.adgroup_id },
  });
}

/** A made-up delivery in Google's own shape, for tests and practice. */
export const sampleGoogleLead: GoogleLeadBody = {
  lead_id: 'TeSter-123-ABCDEFGHIJKLMNOPQRSTUVWXYZ', api_version: '1.0', form_id: 40000000000, campaign_id: 123456789, adgroup_id: 20000000000,
  creative_id: 30000000000, gcl_id: 'TeSter-123-gclid', is_test: true, google_key: 'set-in-the-form',
  user_column_data: [
    { column_name: 'Full Name', string_value: 'Test Patient', column_id: 'FULL_NAME' },
    { column_name: 'User Phone', string_value: '+919000000056', column_id: 'PHONE_NUMBER' },
    { column_name: 'City', string_value: 'Gandhinagar', column_id: 'CITY' },
  ],
};

export const googleAdsConnector: Connector<GoogleLeadBody, never> = {
  name: 'google-ads',
  async handleInbound(body) {
    const mapped = googleLeadToPayload(body);
    if ('problem' in mapped) return { ok: false, retry: false, reason: mapped.problem };
    return {
      ok: true,
      events: [{ name: 'touch.recorded', subjectType: 'lead', subjectRef: `google-ads:${body.lead_id}`, occurredAt: new Date().toISOString(),
        idempotencyKey: `google-ads:${body.lead_id}`, payload: mapped.lead as unknown as Record<string, unknown> }],
    };
  },
  async send() {
    // Sending stage names back to Google (offline conversions) comes with the ads manager in Phase 5.
    return { ok: false, retry: false, reason: 'Nothing is sent to Google yet' };
  },
  async healthCheck(): Promise<ConnectorHealth> {
    const ready = Boolean(process.env.GOOGLE_LEADS_VERIFY_TOKEN && process.env.WEBHOOK_INTAKE_API_KEY);
    return { ok: ready, stub: !ready, checkedAt: new Date().toISOString(), detail: ready ? 'Keys are set' : 'The Google lead-form key is not set' };
  },
};
