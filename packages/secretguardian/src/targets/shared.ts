/** Helpers for targets: safe JSON merging, managed blocks, regex and TOML escaping. */
import { existsSync, readFileSync } from 'node:fs';

export type Json = Record<string, unknown>;

export const BLOCK_START = '# >>> SecretGuardian (managed, do not edit) >>>';
export const BLOCK_END = '# <<< SecretGuardian <<<';
/** Recognizes our own hook entries in any agent's config. */
export const HOOK_MARK = /\bsecretguardian\b.*\bhook\b.*--agent/;

/** Reads a JSON object file; refuses to go on (rather than overwrite) when it is not valid JSON. */
export function readJson(path: string): Json {
  if (!existsSync(path)) return {};
  const text = readFileSync(path, 'utf8').trim();
  if (!text) return {};
  try {
    const v = JSON.parse(text);
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error('not an object');
    return v as Json;
  } catch (err) {
    throw new Error(`${path} is not valid JSON, so SecretGuardian will not touch it (${err instanceof Error ? err.message : String(err)})`, {
      cause: err,
    });
  }
}

export function readText(path: string): string {
  try {
    return existsSync(path) ? readFileSync(path, 'utf8') : '';
  } catch {
    return '';
  }
}

export function stringify(v: unknown): string {
  return `${JSON.stringify(v, null, 2)}\n`;
}

export function obj(parent: Json, key: string): Json {
  const v = parent[key];
  if (typeof v === 'object' && v !== null && !Array.isArray(v)) return v as Json;
  const fresh: Json = {};
  parent[key] = fresh;
  return fresh;
}

export function arr(parent: Json, key: string): unknown[] {
  const v = parent[key];
  if (Array.isArray(v)) return v;
  const fresh: unknown[] = [];
  parent[key] = fresh;
  return fresh;
}

/** Removes the strings we added last time, then adds the new ones once. The person's own entries stay. */
export function syncStrings(list: unknown[], previous: string[], next: string[]): void {
  for (let i = list.length - 1; i >= 0; i--) {
    if (typeof list[i] === 'string' && previous.includes(list[i] as string)) list.splice(i, 1);
  }
  for (const s of next) if (!list.includes(s)) list.push(s);
}

/** Replaces our hook entries in a `[{matcher, hooks: [{command}]}]` list (Claude Code, Codex, Gemini CLI). */
export function syncHookGroups(groups: unknown[], entry: Json): void {
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i] as Json;
    const hooks = Array.isArray(g?.hooks) ? (g.hooks as Json[]) : [];
    const kept = hooks.filter((h) => !(typeof h?.command === 'string' && HOOK_MARK.test(h.command)));
    if (kept.length === 0 && hooks.length > 0) groups.splice(i, 1);
    else if (kept.length !== hooks.length) g.hooks = kept;
  }
  groups.push(entry);
}

/** Replaces our hook entries in a flat `[{command}]` list (Cursor). */
export function syncFlatHooks(list: unknown[], entry: Json): void {
  for (let i = list.length - 1; i >= 0; i--) {
    const h = list[i] as Json;
    if (typeof h?.command === 'string' && HOOK_MARK.test(h.command)) list.splice(i, 1);
  }
  list.push(entry);
}

/** Writes `lines` between our markers in a text file such as `.cursorignore`, keeping the rest. */
export function managedBlock(existing: string, lines: string[]): string {
  const block = [BLOCK_START, ...lines, BLOCK_END].join('\n');
  const start = existing.indexOf(BLOCK_START);
  const end = existing.indexOf(BLOCK_END);
  if (start >= 0 && end > start) return existing.slice(0, start) + block + existing.slice(end + BLOCK_END.length);
  const sep = existing && !existing.endsWith('\n') ? '\n\n' : existing ? '\n' : '';
  return `${existing}${sep}${block}\n`;
}

/** Lines inside our managed block, or [] when there is none. */
export function managedLines(text: string): string[] {
  const start = text.indexOf(BLOCK_START);
  const end = text.indexOf(BLOCK_END);
  if (start < 0 || end < start) return [];
  return text.slice(start + BLOCK_START.length, end).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

export const hasWildcard = (tokens: string[]): boolean => tokens.some((t) => /[*?]/.test(t));

/** Patterns that make sense in a project ignore file (no home-folder paths). */
export const projectPatterns = (patterns: string[]): string[] => patterns.filter((p) => !p.startsWith('~'));

export function hookInstalled(paths: string[], agent: string): boolean {
  const re = new RegExp(`secretguardian\\b.*\\bhook\\b.*--agent ${agent}\\b`);
  return paths.some((p) => re.test(readText(p)));
}

export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

/** gitignore-style glob to a regex fragment for paths inside a JSON string. */
export function globToRegex(glob: string): string {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i] ?? '';
    if (c === '*') {
      if (glob[i + 1] === '*') {
        out += '[^"]*';
        i++;
        if (glob[i + 1] === '/') i++;
      } else out += '[^/"]*';
    } else if (c === '?') out += '[^/"]';
    else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return out;
}

/** A TOML basic string. */
export const toml = (s: string): string => JSON.stringify(s);

export const GENERATED_HEADER = [
  '# Generated by SecretGuardian from .secretguardian.yml. Do not edit: run `secretguardian compile` again.',
  '# Generado por el Guardián de Secretos. No lo edites: vuelve a ejecutar `secretguardian compile`.',
];
