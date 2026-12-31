import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const repo = join(import.meta.dirname, '..', '..', '..');
const read = (p: string) => readFileSync(join(repo, p), 'utf8');
const version = (p: string) => (JSON.parse(read(p)) as { version: string }).version;

/** Keeps the CLI, the npm package, the Claude Code plugin and the changelog on one version. */
describe('release metadata', () => {
  const cli = version('packages/secretguardian/package.json');
  it('the CLI prints the package version', () => {
    expect(read('packages/secretguardian/src/cli.ts')).toContain(`const VERSION = '${cli}';`);
  });
  it('the plugin and the monorepo use the same version', () => {
    expect(version('plugin/.claude-plugin/plugin.json')).toBe(cli);
    expect(version('package.json')).toBe(cli);
  });
  it('the CLI depends on the hooks core version in this repo', () => {
    const deps = (JSON.parse(read('packages/secretguardian/package.json')) as { dependencies: Record<string, string> }).dependencies;
    expect(deps['secretguardian-hooks-core']).toBe(version('packages/hooks-core/package.json'));
  });
  it('the changelog has an entry for this version', () => {
    expect(read('CHANGELOG.md')).toMatch(new RegExp(`^## ${cli.replace(/\./g, '\\.')} - \\d{4}-\\d{2}-\\d{2}$`, 'm'));
  });
});
