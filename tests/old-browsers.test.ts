import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Files that only run on the server. */
const SERVER_ONLY = new Set(['src/lib/ask-ai.ts']);
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : []; });

describe('phones and tablets that are a few years old', () => {
  const all = files('src').map((path) => ({ path, text: readFileSync(path, 'utf8') }));
  it('get no search pattern that looks back: Safari before 16.4 refuses the whole file, and the page stays dead', () => {
    expect(all.filter((f) => /\(\?<[=!]/.test(f.text) && !SERVER_ONLY.has(f.path)).map((f) => f.path)).toEqual([]);
  });
  it('and what is left out here is taken by server files only', () => {
    for (const name of Array.from(SERVER_ONLY)) { const from = name.replace('src/', '@/').replace('.ts', ''); expect(all.filter((f) => f.text.includes(`'${from}'`)).map((f) => f.path).filter((p) => !/^src\/app\/api\//.test(p))).toEqual([]); }
  });
});
