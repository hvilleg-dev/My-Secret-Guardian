import { join } from 'node:path';
import { arr, GENERATED_HEADER, hookInstalled, obj, readJson, readText, stringify, syncHookGroups, toml } from './shared.js';
import type { NativeCommand, Target } from './types.js';

/** Starlark `prefix_rule()` entries for `.codex/rules/secretguardian.rules`. */
export function codexRulesFile(natives: NativeCommand[]): string {
  const lines = [...GENERATED_HEADER, ''];
  for (const c of natives) {
    lines.push(
      'prefix_rule(',
      `    pattern = ${JSON.stringify(c.tokens)},`,
      `    decision = ${JSON.stringify(c.severity === 'deny' ? 'forbidden' : 'prompt')},`,
      `    justification = ${JSON.stringify(c.reason)},`,
      ')',
      '',
    );
  }
  return lines.join('\n');
}

/** A `[permissions]` profile for `~/.codex/config.toml` (beta in Codex). People paste it themselves. */
export function codexProfileSnippet(patterns: string[]): string {
  const lines = [
    '# Paste into ~/.codex/config.toml (Codex permission profiles are in beta).',
    '# Pégalo en ~/.codex/config.toml (los perfiles de permisos de Codex están en beta).',
    'default_permissions = "secretguardian"',
    '',
    '[permissions.secretguardian.filesystem]',
    '":minimal" = "read"',
  ];
  for (const p of patterns.filter((x) => x.startsWith('~/'))) lines.push(`${toml(p.replace(/\/\*\*$/, ''))} = "deny"`);
  lines.push('', '[permissions.secretguardian.filesystem.":workspace_roots"]', '"." = "write"');
  for (const p of patterns.filter((x) => !x.startsWith('~'))) {
    lines.push(`${toml(p.includes('/') ? p.replace(/^\//, '') : `**/${p}`)} = "deny"`);
  }
  return `${lines.join('\n')}\n`;
}

/** OpenAI Codex CLI: `.codex/rules/*.rules` (execpolicy) plus a `PreToolUse` hook in `.codex/hooks.json`. */
export const codexTarget: Target = {
  id: 'codex',
  displayName: 'OpenAI Codex CLI',
  compile(ctx) {
    const rules = join(ctx.base, '.codex', 'rules', 'secretguardian.rules');
    const path = join(ctx.base, '.codex', 'hooks.json');
    const cfg = readJson(path);
    syncHookGroups(arr(obj(cfg, 'hooks'), 'PreToolUse'), {
      matcher: 'Bash|apply_patch',
      hooks: [{ type: 'command', command: ctx.hookCommand('codex'), timeout: 30, statusMessage: 'SecretGuardian: checking' }],
    });
    return {
      files: [
        { path: rules, content: codexRulesFile(ctx.natives), agent: 'codex', what: 'prefix_rule() for destructive commands' },
        { path, content: stringify(cfg), agent: 'codex', what: 'PreToolUse hook' },
      ],
      notes: [
        ctx.scope === 'project'
          ? 'Codex reads project .codex/ files only after you trust the project, and asks you to trust new hooks with /hooks. / Codex lee .codex/ del proyecto solo si confías en él; aprueba los hooks con /hooks.'
          : 'Codex asks you to trust new hooks with /hooks. / Codex te pide aprobar los hooks nuevos con /hooks.',
        'Codex has no project-level file deny; `secretguardian print codex-profile` gives a profile for ~/.codex/config.toml. / Para bloquear archivos en Codex usa `secretguardian print codex-profile`.',
      ],
    };
  },
  layers(ctx) {
    const profile = /\[permissions\.secretguardian\.filesystem/.test(readText(join(ctx.home, '.codex', 'config.toml')));
    return {
      hook: hookInstalled([join(ctx.root, '.codex', 'hooks.json'), join(ctx.home, '.codex', 'hooks.json')], 'codex'),
      nativePatterns: profile ? [...ctx.patterns] : [],
    };
  },
};
