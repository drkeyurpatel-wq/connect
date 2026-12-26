// A function or a list that lives in a file marked 'use client' cannot be used on the server: the page breaks when it is opened, and neither TypeScript nor the build sees it.
// This looks for files that run on the server and take such a thing from a browser file.   node scripts/check-client-calls.mjs   (also run by tests/client-calls.test.ts)
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..'); const src = path.join(root, 'src');
const files = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.tsx?$/.test(e.name)) files.push(p); } }; walk(src);
const text = new Map(files.map((f) => [f, fs.readFileSync(f, 'utf8')])); const browser = (f) => /^\s*(\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*['"]use client['"]/.test(text.get(f));
const find = (from, spec) => { const base = spec.startsWith('@/') ? path.join(src, spec.slice(2)) : spec.startsWith('.') ? path.resolve(path.dirname(from), spec) : null; return base ? [base + '.ts', base + '.tsx', path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find((p) => text.has(p)) : null; };
// Everything a page, a layout, a route or an action pulls in without passing a browser file runs on the server.
const imports = (f) => [...text.get(f).matchAll(/import\s+(type\s+)?([^;'"]*?)\s*from\s*['"]([^'"]+)['"]/g)].filter((m) => !m[1]).map((m) => ({ names: m[2], to: find(f, m[3]) })).filter((x) => x.to);
const seen = new Set(); const queue = files.filter((f) => /\/(page|layout|route|template|not-found|default)\.tsx?$/.test(f) || /^\s*['"]use server['"]/.test(text.get(f)) || f.endsWith('middleware.ts')); const bad = [];
while (queue.length) {
  const f = queue.pop(); if (seen.has(f) || browser(f)) continue; seen.add(f);
  for (const { names, to } of imports(f)) {
    if (!browser(to)) { queue.push(to); continue; }
    const named = names.match(/\{([^}]*)\}/)?.[1] ?? ''; for (const n of named.split(',').map((x) => x.trim()).filter((x) => x && !x.startsWith('type ')).map((x) => x.split(/\s+as\s+/)[0])) {
      // Types and components may come from a browser file. Names in small letters are functions; names in capitals are lists or settings.
      const isType = new RegExp(`export\\s+(type|interface)\\s+${n}\\b`).test(text.get(to)); if (!isType && (/^[a-z]/.test(n) || /^[A-Z0-9_]+$/.test(n))) bad.push(`${path.relative(root, f)} uses ${n} from ${path.relative(root, to)}`);
    }
  }
}
if (bad.length) { console.log(bad.join('\n')); process.exitCode = 1; } else console.log(`ok: ${seen.size} server files, nothing taken from a browser file`);
