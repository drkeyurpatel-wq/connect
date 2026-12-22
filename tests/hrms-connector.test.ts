import { describe, expect, it } from 'vitest';
import { hrmsConnector } from '@/connectors/hrms';

describe('HRMS connector (stub)', () => {
  it('says plainly that it is a stub', async () => {
    const health = await hrmsConnector.healthCheck();
    expect(health.ok).toBe(true);
    expect(health.stub).toBe(true);
  });

  it('turns the staff list into one staff.synced event each, with exits marked', async () => {
    const staff = await hrmsConnector.fetchStaff();
    const result = await hrmsConnector.handleInbound({ staff });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.events).toHaveLength(staff.length);
    expect(result.events.every((e) => e.name === 'staff.synced')).toBe(true);
    expect(result.events.filter((e) => e.payload.change === 'exited')).toHaveLength(1);
    expect(new Set(result.events.map((e) => e.idempotencyKey)).size).toBe(staff.length);
  });

  it('gives the same key for the same record, so a repeat sync writes nothing twice', async () => {
    const staff = await hrmsConnector.fetchStaff();
    const a = await hrmsConnector.handleInbound({ staff });
    const b = await hrmsConnector.handleInbound({ staff });
    expect(a.ok && b.ok && a.events[0].idempotencyKey === b.events[0].idempotencyKey).toBe(true);
  });

  it('refuses a record without an employee id', async () => {
    const result = await hrmsConnector.handleInbound({
      staff: [{ employeeId: '', fullName: 'X', mobile: '', centreCode: 'SHILAJ', roleCode: 'front_desk', status: 'active' }],
    });
    expect(result.ok).toBe(false);
  });
});
