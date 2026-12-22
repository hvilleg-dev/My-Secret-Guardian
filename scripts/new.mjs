#!/usr/bin/env node
// Scaffolds a new rule pack or agent adapter and registers it.
//   npm run new:pack -- kubernetes "Kubernetes"
//   npm run new:adapter -- windsurf "Windsurf"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [kind, id, titleArg] = process.argv.slice(2);

if (!['pack', 'adapter'].includes(kind ?? '') || !id || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) {
  console.error('Usage: npm run new:pack -- <id> [Title]   |   npm run new:adapter -- <id> [Title]');
  console.error('The id is kebab-case, e.g. kubernetes or windsurf.');
  process.exit(1);
}
const title = titleArg ?? id.replace(/(^|-)([a-z])/g, (_, s, c) => (s ? ' ' : '') + c.toUpperCase());
const camel = id.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());

function render(template, out) {
  if (existsSync(out)) {
    console.error(`Already exists: ${out}`);
    process.exit(1);
  }
  const text = readFileSync(join(root, 'templates', template), 'utf8')
    .replaceAll('__ID__', id)
    .replaceAll('__TITLE__', title)
    .replaceAll('__CAMEL__', camel);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, text);
  console.log(`created ${out.replace(root + '/', '')}`);
}

/** Adds an import and an entry to a registry array in an index.ts file. */
function register(indexPath, importLine, arrayStart, entry) {
  let text = readFileSync(indexPath, 'utf8');
  const lastImport = text.lastIndexOf('\nimport ');
  const lineEnd = text.indexOf('\n', lastImport + 1);
  text = `${text.slice(0, lineEnd + 1)}${importLine}\n${text.slice(lineEnd + 1)}`;
  const at = text.indexOf(arrayStart);
  const close = text.indexOf('];', at);
  if (at < 0 || close < 0) throw new Error(`registry not found in ${indexPath}`);
  const body = text.slice(at + arrayStart.length, close).trim();
  // Adapters keep Claude Code last because it is the detection fallback
  const insert = arrayStart.includes('HookAdapter') ? body.replace(/claudeCode$/, `${entry}, claudeCode`) : `${body}, ${entry}`;
  text = `${text.slice(0, at + arrayStart.length)}${insert}${text.slice(close)}`;
  writeFileSync(indexPath, text);
  console.log(`registered in ${indexPath.replace(root + '/', '')}`);
}

if (kind === 'pack') {
  const sg = join(root, 'packages', 'secretguardian');
  render('pack/pack.ts.tmpl', join(sg, 'src', 'packs', `${id}.ts`));
  render('pack/pack.test.ts.tmpl', join(sg, 'test', `pack-${id}.test.ts`));
  register(join(sg, 'src', 'packs', 'index.ts'), `import { ${camel}Pack } from './${id}.js';`, 'const registry: RulePack[] = [', `${camel}Pack`);
  console.log(`\nNext: write the rules in packages/secretguardian/src/packs/${id}.ts, then npm test.`);
} else {
  const core = join(root, 'packages', 'hooks-core');
  const sg = join(root, 'packages', 'secretguardian');
  render('adapter/adapter.ts.tmpl', join(core, 'src', 'adapters', `${id}.ts`));
  render('adapter/fixture.json.tmpl', join(core, 'test', 'fixtures', id, 'v1', 'shell.json'));
  render('adapter/target.ts.tmpl', join(sg, 'src', 'targets', `${id}.ts`));
  register(join(core, 'src', 'adapters', 'index.ts'), `import { ${camel} } from './${id}.js';`, 'const registry: HookAdapter[] = [', camel);
  register(join(sg, 'src', 'targets', 'index.ts'), `import { ${camel}Target } from './${id}.js';`, 'const registry: Target[] = [', `${camel}Target`);
  console.log('\nNext: fill in the TODOs with the agent\'s real hook format, replace the fixture with a real payload, then npm test.');
}
