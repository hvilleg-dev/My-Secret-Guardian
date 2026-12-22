#!/usr/bin/env node
// Fails when any installed package uses a GPL, AGPL, LGPL or SSPL license (copyleft is not allowed here).
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const BANNED = /\b(A?GPL|LGPL|SSPL)\b/i;
const bad = [];
let checked = 0;

function visit(dir) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.')) continue;
    const full = join(dir, name);
    if (name.startsWith('@')) {
      visit(full);
      continue;
    }
    const pj = join(full, 'package.json');
    if (existsSync(pj)) {
      const pkg = JSON.parse(readFileSync(pj, 'utf8'));
      const license = typeof pkg.license === 'string' ? pkg.license : JSON.stringify(pkg.license ?? pkg.licenses ?? '');
      checked++;
      if (BANNED.test(license)) bad.push(`${pkg.name}@${pkg.version}: ${license}`);
    }
    visit(join(full, 'node_modules'));
  }
}

visit(join(process.cwd(), 'node_modules'));
if (bad.length > 0) {
  console.error(`Copyleft licenses found:\n${bad.join('\n')}`);
  process.exit(1);
}
console.log(`License check passed (${checked} packages, no GPL/AGPL/LGPL/SSPL).`);
