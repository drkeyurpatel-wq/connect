import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { eventDetail, eventLabel, hasWords } from '@/lib/event-labels';

describe('timeline wording', () => {
  it('names the discharge step in plain words', () => {
    expect(eventLabel('discharge.step.completed')).toBe('Discharge step done');
    expect(eventDetail('discharge.step.completed', { step_code: 'FINAL_BILL' })).toBe('final bill');
  });
  it('shows a stage move without the raw code', () => {
    expect(eventDetail('journey.stage.changed', { to_stage_code: 'DATE_BOOKED' })).toBe('to date booked');
  });
  it('has a label for the referring doctor link events', () => {
    expect(eventLabel('referrer.link.issued')).not.toContain('.');
    expect(eventLabel('referrer.link.revoked')).not.toContain('.');
  });
  it('says how an emergency on its way ended', () => {
    expect(eventDetail('emergency.closed', { how: 'no_show' })).toBe('did not come'); expect(eventDetail('emergency.announced', { expected_at: '2026-12-28T09:00:00Z' })).toContain('2:30');
  });
});

/** Needs the test copy (docs/LOCAL_TEST_COPY.md). A name that is put together in the database ("daycare." || status) is looked up by what stands in the log. */
describe.skipIf(!process.env.TEST_DB)('every event the database can write', () => {
  it('has plain words for the history of a patient', () => {
    const sql = `select distinct name from crm.event union select distinct (regexp_matches(pg_get_functiondef(p.oid), 'write_event\\(''([a-z_.]*[a-z_])''', 'g'))[1] from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.prokind = 'f'`;
    const names = execFileSync('psql', [process.env.TEST_DB as string, '-At', '-c', sql]).toString().trim().split('\n');
    expect(names.length).toBeGreaterThan(100); expect(names.filter((n) => !hasWords(n))).toEqual([]);
  });
  it('stands in docs/EVENTS.md', () => {
    // Names that are put together from a status ("daycare." || status) are written there one by one; here only the whole names are looked for.
    const sql = `select distinct (regexp_matches(pg_get_functiondef(p.oid), 'write_event\\(''([a-z_.]*[a-z_])''', 'g'))[1] from pg_proc p where p.pronamespace = 'crm_private'::regnamespace and p.prokind = 'f'`;
    const names = execFileSync('psql', [process.env.TEST_DB as string, '-At', '-c', sql]).toString().trim().split('\n'); const doc = readFileSync('docs/EVENTS.md', 'utf8');
    expect(names.length).toBeGreaterThan(100); expect(names.filter((n) => !doc.includes(`\`${n}\``))).toEqual([]);
  });
});
