// Copies the tree-sitter runtime and grammar .wasm files (all MIT) into ./wasm,
// together with their licenses, so the published package needs no native build.
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'wasm');
const require = createRequire(join(here, '..', 'package.json'));
mkdirSync(out, { recursive: true });

function pkgRoot(name) {
  let dir = dirname(require.resolve(name));
  for (;;) {
    const pj = join(dir, 'package.json');
    if (existsSync(pj) && JSON.parse(readFileSync(pj, 'utf8')).name === name) return dir;
    const up = dirname(dir);
    if (up === dir) throw new Error(`package root not found for ${name}`);
    dir = up;
  }
}

// web-tree-sitter 0.27 renamed its runtime from tree-sitter.wasm to web-tree-sitter.wasm
const items = [
  ['web-tree-sitter', ['web-tree-sitter.wasm', 'tree-sitter.wasm']],
  ['tree-sitter-bash', ['tree-sitter-bash.wasm']],
  ['tree-sitter-powershell', ['tree-sitter-powershell.wasm']],
];
for (const [pkg, names] of items) {
  const root = pkgRoot(pkg);
  const file = names.find((n) => existsSync(join(root, n)));
  if (!file) throw new Error(`no .wasm found in ${pkg} (looked for ${names.join(', ')})`);
  copyFileSync(join(root, file), join(out, file));
  const lic = join(root, 'LICENSE');
  if (existsSync(lic)) copyFileSync(lic, join(out, `${pkg}.LICENSE`));
}
console.log(`wasm files copied to ${out}`);
