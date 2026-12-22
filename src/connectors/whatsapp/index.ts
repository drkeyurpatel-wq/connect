import type { Connector, ConnectorHealth } from '../types';
import { normaliseMobile } from '@/lib/format';

// WhatsApp Business. The provider is not confirmed yet (BUILD_PLAN section 20), so this reads the field names
// the earlier prototype used for AiSensy and nothing is sent out. Replies typed by staff wait as "queued".
// When the provider is confirmed, only this file and the webhook route's signature check change.

export type WhatsAppInbound = { mobile: string; text: string; provider_message_id?: string; profile_name?: string };
export type WhatsAppStatus = { provider_message_id: string; status: 'sent' | 'delivered' | 'read' | 'failed'; error?: string };

const str = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

/** Reads one provider delivery: either a message from a patient or a delivery report for a message we sent. */
export function readWhatsAppDelivery(body: unknown): { message: WhatsAppInbound } | { status: WhatsAppStatus } | { problem: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const id = str(b.messageId ?? b.message_id ?? b.id, 200);
  const state = str(b.status, 20)?.toLowerCase();
  const inbound = b.direction === 'in' || b.type === 'message' || (typeof b.text === 'string' && !state);
  if (inbound) {
    const mobile = normaliseMobile(str(b.mobile ?? b.from ?? b.waId, 30));
    if (!mobile) return { problem: 'The message has no usable mobile number' };
    return { message: { mobile, text: str(b.text ?? b.message, 4000) ?? '', provider_message_id: id, profile_name: str(b.name ?? b.profileName, 80) } };
  }
  if (id && (state === 'sent' || state === 'delivered' || state === 'read' || state === 'failed')) {
    return { status: { provider_message_id: id, status: state, error: str(b.error ?? b.reason, 300) } };
  }
  return { problem: 'Not a message and not a delivery report' };
}

export const whatsappConnector: Connector<unknown, { to: string; body: string }> = {
  name: 'whatsapp',
  async handleInbound(body) {
    const read = readWhatsAppDelivery(body);
    if ('problem' in read) return { ok: false, retry: false, reason: read.problem };
    return { ok: true, events: [] };
  },
  async send() {
    return { ok: false, retry: true, reason: 'WhatsApp is not connected yet; the message stays queued' };
  },
  async healthCheck(): Promise<ConnectorHealth> {
    return { ok: false, stub: true, checkedAt: new Date().toISOString(), detail: 'The WhatsApp provider is not confirmed yet' };
  },
};
