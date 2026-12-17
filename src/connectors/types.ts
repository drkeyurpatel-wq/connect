// Every outside system is an adapter with this shape. Until a connector is live,
// the same event is raised by a staff action, so screens never depend on it.

export type ConnectorHealth = {
  ok: boolean;
  /** True while the connector returns test data instead of calling the real system. */
  stub: boolean;
  checkedAt: string;
  detail?: string;
};

/** An event the connector wants written to crm.event. */
export type ConnectorEvent = {
  name: string;
  subjectType: string;
  subjectRef: string;
  centreCode?: string;
  occurredAt: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
};

export type InboundResult =
  | { ok: true; events: ConnectorEvent[] }
  | { ok: false; retry: boolean; reason: string };

export type SendResult =
  | { ok: true; providerId?: string }
  | { ok: false; retry: boolean; reason: string };

export interface Connector<Inbound = unknown, Outbound = unknown> {
  readonly name: string;
  /** Turns a verified, stored webhook body or a pulled record into events. */
  handleInbound(body: Inbound): Promise<InboundResult>;
  /** Sends something out to the other system. */
  send(message: Outbound): Promise<SendResult>;
  healthCheck(): Promise<ConnectorHealth>;
}
