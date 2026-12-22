import { join } from 'node:path';
import { arr, hasWildcard, hookInstalled, obj, readJson, readText, stringify, syncHookGroups, syncStrings } from './shared.js';
import type { Target } from './types.js';

/** Claude Code `Read(...)` rule for a protected pattern (gitignore-style paths, docs Dec 2026). */
export function claudeReadRule(pattern: string): string {
  let p = pattern.trim();
  if (p.endsWith('/')) p = `${p}**`;
  if (p.startsWith('~/')) return `Read(${p})`;
  if (p.startsWith('/')) return `Read(.${p})`;
  if (!p.includes('/')) return `Read(${p})`;
  return `Read(./${p})`;
}

const bash = (tokens: string[]) => [`Bash(${tokens.join(' ')})`, `Bash(${tokens.join(' ')} *)`];

/**
 * Claude Code: `permissions.deny` / `permissions.ask` in `.claude/settings.json` plus a
 * `PreToolUse` hook. A `Read(...)` deny also blocks Edit and Write on that path.
 */
export const claudeCodeTarget: Target = {
  id: 'claude-code',
  displayName: 'Claude Code',
  compile(ctx) {
    const path = join(ctx.base, '.claude', 'settings.json');
    const settings = readJson(path);
    const permissions = obj(settings, 'permissions');
    const usable = ctx.natives.filter((c) => !hasWildcard(c.tokens));
    const deny = [...ctx.patterns.map(claudeReadRule), ...usable.filter((c) => c.severity === 'deny').flatMap((c) => bash(c.tokens))];
    const ask = usable.filter((c) => c.severity === 'ask').flatMap((c) => bash(c.tokens));
    syncStrings(arr(permissions, 'deny'), ctx.previous(path, 'permissions.deny'), deny);
    syncStrings(arr(permissions, 'ask'), ctx.previous(path, 'permissions.ask'), ask);
    if ((permissions.ask as unknown[]).length === 0) delete permissions.ask;
    ctx.remember(path, 'permissions.deny', deny);
    ctx.remember(path, 'permissions.ask', ask);
    syncHookGroups(arr(obj(settings, 'hooks'), 'PreToolUse'), {
      matcher: 'Bash|PowerShell|Read|Edit|Write|MultiEdit|NotebookEdit|Grep|Glob',
      hooks: [{ type: 'command', command: ctx.hookCommand('claude-code'), timeout: 30 }],
    });
    return {
      files: [{ path, content: stringify(settings), agent: 'claude-code', what: 'permissions.deny (Read/Bash) + PreToolUse hook' }],
      notes: [],
    };
  },
  layers(ctx) {
    const files = [join(ctx.root, '.claude', 'settings.json'), join(ctx.root, '.claude', 'settings.local.json'), join(ctx.home, '.claude', 'settings.json')];
    const text = files.map(readText).join('\n');
    return {
      hook: hookInstalled(files, 'claude-code'),
      nativePatterns: ctx.patterns.filter((p) => text.includes(JSON.stringify(claudeReadRule(p)))),
    };
  },
};
