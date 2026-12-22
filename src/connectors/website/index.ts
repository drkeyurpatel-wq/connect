import type { Connector, ConnectorHealth } from '../types';
import { createClient } from '@/lib/supabase/server';

// The Health1 website writes its forms and chat to its own tables. The database reads those tables once a
// minute (crm_private.website_pull, migration 0025) and turns each new row into a lead, so there is nothing
// to receive here. When the website posts to POST /api/v1/leads instead, the pull is switched off.

export const websiteConnector: Connector<never, never> = {
  name: 'website',
  async handleInbound() {
    return { ok: false, retry: false, reason: 'Website enquiries are read inside the database, not posted here' };
  },
  async send() {
    return { ok: false, retry: false, reason: 'Nothing is sent to the website yet' };
  },
  async healthCheck(): Promise<ConnectorHealth> {
    const { data } = await createClient().schema('crm').from('connector_status').select('last_success_at, last_error').eq('connector', 'website').maybeSingle();
    const row = data as { last_success_at: string | null; last_error: string | null } | null;
    const fresh = row?.last_success_at ? Date.now() - new Date(row.last_success_at).getTime() < 5 * 60_000 : false;
    return { ok: fresh && !row?.last_error, stub: false, checkedAt: new Date().toISOString(), detail: fresh ? 'Read in the last 5 minutes' : row?.last_error ?? 'Not read in the last 5 minutes' };
  },
};
