#!/usr/bin/env node
// Fails (exit 1) if any tracked-looking file contains a credential pattern. Runs in CI and Vercel build.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { findSecrets } from '../src/redact.js';

const root = process.argv[2] ?? '.';
const SKIP = new Set(['node_modules', '.git', '.vercel', 'runs']);
const hits = [];

(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else if (st.size < 2_000_000) {
      const text = readFileSync(p, 'utf8');
      for (const h of findSecrets(text)) hits.push(`${relative(root, p)}:${h.index} ${h.name}`);
      if (/^\.env(\..+)?$/.test(name) && name !== '.env.example') hits.push(`${relative(root, p)} env file present`);
    }
  }
})(root);

if (hits.length) {
  console.error('secret-scan: FAIL\n' + hits.join('\n'));
  process.exit(1);
}
console.log('secret-scan: clean');
