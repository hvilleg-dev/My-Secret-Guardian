import { describe, expect, it } from 'vitest';
import { compile, DEFAULT_POLICY, formatReport, verify } from '../src/index.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { sandbox } from './helpers.js';

describe('verify', () => {
  it('does not list its own policy, lock and rules files as possible secrets', () => {
    const { root, home } = sandbox({
      '.secretguardian.yml': 'version: 1\n',
      '.secretguardian.lock.json': '{}\n',
      '.codex/rules/secretguardian.rules': '# rules\n',
      'config/secret-notes.txt': 'fake\n',
    });
    expect(verify(DEFAULT_POLICY, root, home).uncovered).toEqual(['config/secret-notes.txt']);
  });

  it('shows every protected file as visible before compile and blocked after', () => {
    const { root, home } = sandbox({ '.env': 'FAKE=1\n', 'api/token.txt': 'fake\n', 'README.md': '# x\n', '~/.ssh/id_rsa': 'fake\n' });
    const before = verify(DEFAULT_POLICY, root, home);
    expect(before.files.map((f) => f.path).sort()).toEqual(['.env', '~/.ssh']);
    expect(before.files[0]?.agents).toMatchObject({ 'claude-code': 'visible', codex: 'visible', cursor: 'visible', 'gemini-cli': 'visible' });
    expect(before.uncovered).toEqual(['api/token.txt']);

    for (const f of compile({ policy: DEFAULT_POLICY, root, home, scope: 'project', targets: ['claude-code', 'cursor'] }).files) {
      mkdirSync(dirname(f.path), { recursive: true });
      writeFileSync(f.path, f.content);
    }
    const after = verify(DEFAULT_POLICY, root, home);
    const env = after.files.find((f) => f.path === '.env');
    expect(env?.agents).toMatchObject({ 'claude-code': 'blocked', codex: 'visible', cursor: 'blocked', 'gemini-cli': 'visible' });
    expect(after.agents['claude-code']?.nativePatterns.length).toBe(after.patternCount);
    expect(formatReport(after)).toContain('VISIBLE');
  });

  it('counts native-only protection as partial', () => {
    const { root, home } = sandbox({ '.env': 'FAKE=1\n', '.geminiignore': '# >>> SecretGuardian (managed, do not edit) >>>\n.env\n# <<< SecretGuardian <<<\n' });
    expect(verify(DEFAULT_POLICY, root, home).files[0]?.agents['gemini-cli']).toBe('partial');
  });
});
