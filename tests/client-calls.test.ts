import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, it } from 'vitest';

// A function from a 'use client' file cannot be called on the server: the page breaks when somebody opens it, and neither TypeScript nor the build says so.
it('no page on the server uses a function or a list from a browser file', () => {
  let out = ''; try { out = execFileSync('node', [path.join(__dirname, '..', 'scripts', 'check-client-calls.mjs')]).toString(); } catch (e) { out = String((e as { stdout?: Buffer }).stdout ?? e); }
  expect(out).toMatch(/^ok: /);
});
