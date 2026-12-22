import type { Connector, ConnectorHealth, ConnectorEvent, InboundResult, SendResult } from '../types';

// HRMS staff sync. This is a stub: it returns made-up staff so the sync path can be
// built and tested before the real HRMS is connected. Nothing here calls a real system.

export type HrmsStaffRecord = {
  employeeId: string;
  fullName: string;
  mobile: string;
  centreCode: string;
  roleCode: string;
  status: 'active' | 'exited';
  exitedOn?: string;
};

export type HrmsInbound = { staff: HrmsStaffRecord[] };

/** What Health1 Connect reports back to HRMS for appraisals. */
export type HrmsOutbound = {
  employeeId: string;
  month: string;
  tasksClosed: number;
  tasksClosedInTime: number;
};

const STUB_STAFF: HrmsStaffRecord[] = [
  { employeeId: 'TEST-0001', fullName: 'Test Front Desk', mobile: '+919000000001', centreCode: 'SHILAJ', roleCode: 'front_desk', status: 'active' },
  { employeeId: 'TEST-0002', fullName: 'Test Call Centre', mobile: '+919000000002', centreCode: 'SHILAJ', roleCode: 'call_centre_agent', status: 'active' },
  { employeeId: 'TEST-0003', fullName: 'Test Counsellor', mobile: '+919000000003', centreCode: 'VASTRAL', roleCode: 'counsellor', status: 'active' },
  { employeeId: 'TEST-0004', fullName: 'Test Nurse', mobile: '+919000000004', centreCode: 'MODASA', roleCode: 'nursing_incharge', status: 'exited', exitedOn: '2026-11-30' },
];

function toEvent(record: HrmsStaffRecord, now: string): ConnectorEvent {
  const change = record.status === 'exited' ? 'exited' : 'joined';
  return {
    name: 'staff.synced',
    subjectType: 'staff',
    subjectRef: record.employeeId,
    centreCode: record.centreCode,
    occurredAt: now,
    idempotencyKey: `hrms:${record.employeeId}:${change}:${record.exitedOn ?? 'active'}`,
    payload: { hrms_employee_id: record.employeeId, change, role_code: record.roleCode },
  };
}

export const hrmsConnector: Connector<HrmsInbound, HrmsOutbound> & {
  /** Pulls the staff list. The stub returns the same four test people every time. */
  fetchStaff(): Promise<HrmsStaffRecord[]>;
} = {
  name: 'hrms',

  async fetchStaff() {
    return STUB_STAFF.map((s) => ({ ...s }));
  },

  async handleInbound(body): Promise<InboundResult> {
    if (!body || !Array.isArray(body.staff)) {
      return { ok: false, retry: false, reason: 'Staff list is missing' };
    }
    const bad = body.staff.find((s) => !s.employeeId || !s.fullName || !s.centreCode);
    if (bad) {
      return { ok: false, retry: false, reason: 'A staff record has no employee id, name or centre' };
    }
    const now = new Date().toISOString();
    return { ok: true, events: body.staff.map((s) => toEvent(s, now)) };
  },

  async send(message): Promise<SendResult> {
    if (message.tasksClosedInTime > message.tasksClosed) {
      return { ok: false, retry: false, reason: 'In-time count is more than the total' };
    }
    return { ok: true, providerId: `stub-${message.employeeId}-${message.month}` };
  },

  async healthCheck(): Promise<ConnectorHealth> {
    return { ok: true, stub: true, checkedAt: new Date().toISOString(), detail: 'Test data only. HRMS is not connected.' };
  },
};
