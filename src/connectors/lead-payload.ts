import { normaliseMobile } from '@/lib/format';

/** The enquiry in the form lead intake understands. Same fields as POST /api/v1/leads. */
export type LeadPayload = {
  full_name: string;
  mobile: string;
  source_code: string;
  kind: 'form' | 'message';
  centre_code?: string;
  city?: string;
  concern?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  click_id_type?: 'gclid' | 'fbclid';
  click_id?: string;
  is_training?: boolean;
  raw?: Record<string, unknown>;
};

const clean = (v: unknown, max: number): string | undefined => {
  const s = typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
  return s ? s.slice(0, max) : undefined;
};

/**
 * Builds a lead from the answers of an ad lead form. Answers are matched by the usual field names;
 * any other question and its answer go into the concern text so the agent can read them.
 */
export function leadFromAnswers(answers: Record<string, string>, base: Omit<LeadPayload, 'full_name' | 'mobile'>): { lead: LeadPayload } | { problem: string } {
  const get = (...keys: string[]) => {
    for (const k of keys) if (answers[k]?.trim()) return answers[k].trim();
    return undefined;
  };
  const name = get('full_name', 'name') ?? [get('first_name'), get('last_name')].filter(Boolean).join(' ');
  const mobile = normaliseMobile(get('phone_number', 'phone', 'mobile', 'mobile_number', 'work_phone_number'));
  if (!mobile) return { problem: 'The form answer has no usable mobile number' };
  const known = new Set(['full_name', 'name', 'first_name', 'last_name', 'phone_number', 'phone', 'mobile', 'mobile_number', 'work_phone_number',
    'city', 'email', 'work_email', 'centre', 'center', 'branch', 'preferred_centre', 'preferred_center', 'hospital']);
  const extra = Object.entries(answers).filter(([k, v]) => !known.has(k) && v?.trim())
    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v.trim()}`).join('. ');
  const centre = get('centre', 'center', 'branch', 'preferred_centre', 'preferred_center', 'hospital');
  return {
    lead: {
      ...base,
      full_name: (name && name.length >= 2 ? name : 'Name not given').slice(0, 120),
      mobile,
      centre_code: centre ? centre.replace(/health1/i, '').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 40) || undefined : undefined,
      city: clean(get('city'), 80),
      concern: clean([base.concern, extra].filter(Boolean).join('. '), 300),
    },
  };
}

export { clean };
