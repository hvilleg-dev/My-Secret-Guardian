import { join } from 'node:path';
import {
  arr, escapeRegex, GENERATED_HEADER, globToRegex, hasWildcard, hookInstalled, managedBlock, managedLines, obj,
  projectPatterns, readJson, readText, stringify, syncHookGroups, toml,
} from './shared.js';
import type { NativeCommand, PlannedFile, Target } from './types.js';

function readRegex(pattern: string): string {
  let p = pattern.trim();
  if (p.endsWith('/')) p = `${p}**`;
  if (p.startsWith('~/')) return `"file_path":"[^"]*/${globToRegex(p.slice(2))}"`;
  if (p.startsWith('/')) p = p.slice(1);
  return `"file_path":"(?:[^"]*/)?${globToRegex(p)}"`;
}

/** Policy engine rules for `~/.gemini/policies/secretguardian.toml`. */
export function geminiPolicyFile(natives: NativeCommand[], patterns: string[]): string {
  const lines = [...GENERATED_HEADER, ''];
  for (const c of natives) {
    if (hasWildcard(c.tokens)) continue;
    lines.push(
      '[[rule]]',
      'toolName = "run_shell_command"',
      `commandRegex = ${toml(`^${c.tokens.map(escapeRegex).join('\\s+')}(\\s.*)?$`)}`,
      `decision = ${toml(c.severity === 'deny' ? 'deny' : 'ask_user')}`,
      'priority = 900',
      '',
    );
  }
  for (const p of patterns) {
    lines.push('[[rule]]', 'toolName = "read_file"', `argsPattern = ${toml(readRegex(p))}`, 'decision = "deny"', 'priority = 900', '');
  }
  return lines.join('\n');
}

/**
 * Gemini CLI: `.geminiignore` block and a `BeforeTool` hook in `.gemini/settings.json`.
 * With `--scope user` it also writes policy-engine rules, because project policy files
 * are documented as not read yet (December 2026).
 */
export const geminiCliTarget: Target = {
  id: 'gemini-cli',
  displayName: 'Gemini CLI',
  compile(ctx) {
    const files: PlannedFile[] = [];
    const notes: string[] = [];
    if (ctx.scope === 'project') {
      const ignore = join(ctx.base, '.geminiignore');
      files.push({ path: ignore, content: managedBlock(readText(ignore), projectPatterns(ctx.patterns)), agent: 'gemini-cli', what: '.geminiignore block' });
      notes.push('Gemini CLI does not read project policy files yet; run `secretguardian compile --scope user --target gemini-cli` for its native rules. / Para las reglas nativas de Gemini CLI usa --scope user.');
    } else {
      files.push({
        path: join(ctx.base, '.gemini', 'policies', 'secretguardian.toml'),
        content: geminiPolicyFile(ctx.natives, ctx.patterns),
        agent: 'gemini-cli',
        what: 'policy engine rules (shell + read_file)',
      });
    }
    const path = join(ctx.base, '.gemini', 'settings.json');
    const settings = readJson(path);
    syncHookGroups(arr(obj(settings, 'hooks'), 'BeforeTool'), {
      matcher: 'run_shell_command|read_file|read_many_files|glob|search_file_content|grep|write_file|replace',
      hooks: [{ name: 'secretguardian', type: 'command', command: ctx.hookCommand('gemini-cli'), timeout: 10000 }],
    });
    files.push({ path, content: stringify(settings), agent: 'gemini-cli', what: 'BeforeTool hook' });
    return { files, notes };
  },
  layers(ctx) {
    const lines = managedLines(readText(join(ctx.root, '.geminiignore')));
    const policy = readText(join(ctx.home, '.gemini', 'policies', 'secretguardian.toml'));
    return {
      hook: hookInstalled([join(ctx.root, '.gemini', 'settings.json'), join(ctx.home, '.gemini', 'settings.json')], 'gemini-cli'),
      nativePatterns: ctx.patterns.filter((p) => lines.includes(p) || policy.includes(toml(readRegex(p)))),
    };
  },
};
