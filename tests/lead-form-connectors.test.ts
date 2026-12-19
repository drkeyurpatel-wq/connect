import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { metaLeadRefs, metaLeadToPayload, sampleMetaLead, verifyMetaSignature } from '@/connectors/meta';
import { googleLeadToPayload, sampleGoogleLead, verifyGoogleKey } from '@/connectors/google-ads';

describe('Meta lead forms', () => {
  it('accepts only a body signed with the app secret', () => {
    const body = JSON.stringify({ object: 'page', entry: [] });
    const good = 'sha256=' + createHmac('sha256', 'secret').update(body).digest('hex');
    expect(verifyMetaSignature(body, good, 'secret')).toBe(true);
    expect(verifyMetaSignature(body + ' ', good, 'secret')).toBe(false);
    expect(verifyMetaSignature(body, good, 'other')).toBe(false);
    expect(verifyMetaSignature(body, null, 'secret')).toBe(false);
    expect(verifyMetaSignature(body, good, undefined)).toBe(false);
  });

  it('finds every lead id in a delivery and ignores other changes', () => {
    const refs = metaLeadRefs({ object: 'page', entry: [{ changes: [
      { field: 'leadgen', value: { leadgen_id: '111', form_id: '9', page_id: '7' } },
      { field: 'feed', value: { post_id: 'x' } },
      { field: 'leadgen', value: { leadgen_id: 'not-a-number' } },
    ] }, { changes: [{ field: 'leadgen', value: { leadgen_id: '222' } }] }] });
    expect(refs.map((r) => r.leadgen_id)).toEqual(['111', '222']);
  });

  it('turns the answers into an enquiry with its campaign', () => {
    const out = metaLeadToPayload(sampleMetaLead);
    expect('lead' in out).toBe(true);
    if (!('lead' in out)) return;
    expect(out.lead).toMatchObject({
      full_name: 'Test Patient', mobile: '+919000000055', source_code: 'META_LEAD_FORM', centre_code: 'SHILAJ', city: 'Ahmedabad',
      utm_source: 'facebook', utm_medium: 'paid', utm_campaign: 'Joint care December',
    });
    expect(out.lead.concern).toContain('Knee pain while climbing stairs');
  });

  it('says so when there is no usable mobile number', () => {
    const out = metaLeadToPayload({ ...sampleMetaLead, field_data: [{ name: 'full_name', values: ['A B'] }, { name: 'phone_number', values: ['12345'] }] });
    expect('problem' in out).toBe(true);
  });
});

describe('Google Ads lead forms', () => {
  it('checks the shared key', () => {
    expect(verifyGoogleKey(sampleGoogleLead, 'set-in-the-form')).toBe(true);
    expect(verifyGoogleKey(sampleGoogleLead, 'something-else')).toBe(false);
    expect(verifyGoogleKey(sampleGoogleLead, undefined)).toBe(false);
  });

  it('turns a delivery into an enquiry, keeps the click id, and marks a Google test lead as practice', () => {
    const out = googleLeadToPayload(sampleGoogleLead);
    expect('lead' in out).toBe(true);
    if (!('lead' in out)) return;
    expect(out.lead).toMatchObject({
      full_name: 'Test Patient', mobile: '+919000000056', source_code: 'GOOGLE_LEAD_FORM', city: 'Gandhinagar',
      click_id_type: 'gclid', click_id: 'TeSter-123-gclid', is_training: true, utm_campaign: '123456789',
    });
  });
});
