import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: { name: string; args: Record<string, unknown> }[] = [];
vi.mock('@/lib/supabase/server', () => ({ createClient: () => ({ schema: () => ({ rpc: (name: string, args: Record<string, unknown>) => { calls.push({ name, args }); return Promise.resolve({ error: null }); } }) }) }));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));

const form = (about: string) => { const f = new FormData(); f.set('centre', 'a7a61b81-4fb0-433b-a3d9-7b892ef5a5ea'); f.set('owner', '4326fef0-f0cf-4a44-a8ef-07f9daf62120'); f.set('title', 'Try the form'); f.set('due', 'week'); f.set('about', about); return f; };

describe('giving a warning to somebody', () => {
  beforeEach(() => { calls.length = 0; });
  it('keeps the whole code, also when the name in it is long: otherwise the warning would not know who has it and be given twice', async () => {
    const { giveAction } = await import('@/app/(staff)/huddle/actions');
    for (const code of ['BED_DIRTY', 'SOURCE_SILENT:Facebook or Instagram lead form', 'OPD_NOT_STARTED:Dr Venkatasubramanian Krishnamurthy Iyer', 'OPD_NOT_STARTED:ડૉ. હરગોવિંદભાઈ જગજીવનદાસ ઉપાધ્યાય']) {
      calls.length = 0; const out = await giveAction({}, form(code)); expect(out.error).toBeUndefined(); expect(calls.map((c) => [c.name, c.args.p_about])).toEqual([['action_give', code]]);
    }
    calls.length = 0; await giveAction({}, form('')); expect(calls[0].args.p_about).toBeNull();
  });
});
