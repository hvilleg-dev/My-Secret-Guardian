import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compile, DEFAULT_POLICY, normalizePolicy } from '../src/index.js';
import type { CompileOptions } from '../src/index.js';
import { sandbox } from './helpers.js';

function apply(opts: CompileOptions) {
  const r = compile(opts);
  for (const f of r.files) {
    mkdirSync(dirname(f.path), { recursive: true });
    writeFileSync(f.path, f.content);
  }
  return r;
}

const BUILTIN = ['claude-code', 'codex', 'cursor', 'gemini-cli'];
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

describe('compile (project scope)', () => {
  it('writes every agent file and keeps the person\'s own settings', () => {
    const { root, home } = sandbox({
      '.claude/settings.json': JSON.stringify({ model: 'x', permissions: { deny: ['Bash(make deploy)'] }, hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'my-own-hook' }] }] } }),
      '.cursorignore': 'node_modules\n',
    });
    const r = apply({ policy: DEFAULT_POLICY, root, home, scope: 'project', targets: BUILTIN });
    expect(r.files.map((f) => f.path.replace(root, '').split('\\').join('/'))).toEqual([
      '/.claude/settings.json',
      '/.codex/rules/secretguardian.rules',
      '/.codex/hooks.json',
      '/.cursorignore',
      '/.cursor/hooks.json',
      '/.geminiignore',
      '/.gemini/settings.json',
      '/.secretguardian.lock.json',
    ]);
    const claude = json(join(root, '.claude/settings.json'));
    expect(claude.model).toBe('x');
    expect(claude.permissions.deny).toContain('Bash(make deploy)');
    expect(claude.permissions.deny).toContain('Read(.env)');
    expect(claude.permissions.deny).toContain('Read(~/.ssh/**)');
    expect(claude.permissions.deny).toContain('Bash(git push --force *)');
    expect(claude.permissions.deny.some((d: string) => d.includes('*)') && d.startsWith('Bash(rm -rf *'))).toBe(false);
    const commands = claude.hooks.PreToolUse.flatMap((g: { hooks: { command: string }[] }) => g.hooks.map((h) => h.command));
    expect(commands).toEqual(['my-own-hook', 'secretguardian hook --agent claude-code']);

    expect(readFileSync(join(root, '.codex/rules/secretguardian.rules'), 'utf8')).toContain('pattern = ["git","push","--force"]');
    expect(json(join(root, '.codex/hooks.json')).hooks.PreToolUse[0].hooks[0].command).toBe('secretguardian hook --agent codex');
    const ignore = readFileSync(join(root, '.cursorignore'), 'utf8');
    expect(ignore.startsWith('node_modules\n')).toBe(true);
    expect(ignore).toContain('.env');
    expect(ignore).not.toContain('~/.ssh');
    expect(json(join(root, '.cursor/hooks.json'))).toMatchObject({ version: 1, hooks: { beforeShellExecution: [{ command: 'secretguardian hook --agent cursor' }] } });
    expect(json(join(root, '.gemini/settings.json')).hooks.BeforeTool[0].hooks[0].command).toBe('secretguardian hook --agent gemini-cli');
  });

  it('is idempotent and removes its old entries when the policy shrinks', () => {
    const { root, home } = sandbox();
    const policy = normalizePolicy({ files: { deny: ['config/prod.yml'] } });
    apply({ policy, root, home, scope: 'project' });
    const first = readFileSync(join(root, '.claude/settings.json'), 'utf8');
    const again = compile({ policy, root, home, scope: 'project' });
    expect(again.files.find((f) => f.path.split('\\').join('/').endsWith('.claude/settings.json'))?.content).toBe(first);
    expect(json(join(root, '.claude/settings.json')).permissions.deny).toContain('Read(./config/prod.yml)');

    apply({ policy: normalizePolicy({ packs: ['git'] }), root, home, scope: 'project' });
    const deny: string[] = json(join(root, '.claude/settings.json')).permissions.deny;
    expect(deny).not.toContain('Read(./config/prod.yml)');
    expect(deny).not.toContain('Read(.env)');
    expect(deny).toContain('Bash(git reset --hard)');
    expect(json(join(root, '.claude/settings.json')).hooks.PreToolUse).toHaveLength(1);
  });

  it('uses a custom hook command and only the chosen targets', () => {
    const { root, home } = sandbox();
    const r = compile({ policy: DEFAULT_POLICY, root, home, scope: 'project', targets: ['cursor'], hookCommand: 'npx secretguardian' });
    expect(r.files.map((f) => f.agent)).toEqual(['cursor', 'cursor', 'secretguardian']);
    expect(r.files[1]?.content).toContain('npx secretguardian hook --agent cursor');
  });

  it('refuses to overwrite a settings file that is not valid JSON', () => {
    const { root, home } = sandbox({ '.claude/settings.json': '{ broken' });
    expect(() => compile({ policy: DEFAULT_POLICY, root, home, scope: 'project' })).toThrow(/not valid JSON/);
  });
});

describe('compile (user scope)', () => {
  it('writes into the home folder, with Gemini CLI policy rules', () => {
    const { root, home } = sandbox();
    const r = apply({ policy: DEFAULT_POLICY, root, home, scope: 'user', targets: ['gemini-cli', 'codex'] });
    expect(r.files.every((f) => f.path.startsWith(home))).toBe(true);
    const toml = readFileSync(join(home, '.gemini/policies/secretguardian.toml'), 'utf8');
    expect(toml).toContain('toolName = "run_shell_command"');
    expect(toml).toContain('decision = "deny"');
    expect(toml).toContain('toolName = "read_file"');
    expect(readFileSync(join(home, '.codex/rules/secretguardian.rules'), 'utf8')).toContain('forbidden');
  });
});
