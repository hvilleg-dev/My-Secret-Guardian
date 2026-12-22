#!/usr/bin/env node
// Builds the Claude Code plugin: one ESM file plus the tree-sitter .wasm files.
// The plugin then works from a git install, with no npm install step.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'plugin', 'dist');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'wasm'), { recursive: true });

await build({
  entryPoints: [join(root, 'packages', 'secretguardian', 'src', 'cli.ts')],
  outfile: join(out, 'secretguardian.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  legalComments: 'eof',
  alias: { 'secretguardian-hooks-core': join(root, 'packages', 'hooks-core', 'src', 'index.ts') },
  banner: {
    js: "import { createRequire as __sgCreateRequire } from 'node:module'; const require = __sgCreateRequire(import.meta.url);",
  },
});

const wasmDir = join(root, 'packages', 'hooks-core', 'wasm');
for (const f of readdirSync(wasmDir)) copyFileSync(join(wasmDir, f), join(out, 'wasm', f));
console.log(`plugin bundle written to ${out}`);
