import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { activeRules } from './packs/index.js';
import { protectedPatterns } from './policy/policy.js';
import type { Policy } from './policy/policy.js';
import { getTarget, listTargets } from './targets/index.js';
import type { NativeCommand, PlannedFile, Scope, TargetContext } from './targets/index.js';

export interface CompileOptions {
  policy: Policy;
  root: string;
  home: string;
  scope: Scope;
  /** Target ids; all registered targets when left out. */
  targets?: string[];
  /** Command that runs the CLI, e.g. `secretguardian` or `npx secretguardian`. */
  hookCommand?: string;
}

export interface CompileResult {
  files: PlannedFile[];
  notes: string[];
}

/** What SecretGuardian added to each file last time, so a new compile can take it out first. */
export interface LockFile {
  version: 1;
  files: Record<string, Record<string, string[]>>;
}

export function nativeCommands(policy: Policy): NativeCommand[] {
  const out: NativeCommand[] = [];
  for (const rule of activeRules(policy.packs, policy.commands.disable, policy.commands.severity)) {
    for (const tokens of rule.native ?? []) out.push({ tokens, severity: rule.severity, reason: `${rule.en} [${rule.id}]` });
  }
  for (const [list, severity] of [[policy.commands.deny, 'deny'], [policy.commands.ask, 'ask']] as const) {
    for (const r of list) {
      if (r.prefix) out.push({ tokens: r.prefix.trim().split(/\s+/), severity, reason: r.reason ?? `Project policy: ${r.prefix}` });
    }
  }
  return out;
}

export function lockPath(opts: Pick<CompileOptions, 'scope' | 'root' | 'home'>): string {
  return opts.scope === 'user' ? join(opts.home, '.secretguardian', 'lock.json') : join(opts.root, '.secretguardian.lock.json');
}

export function readLock(path: string): LockFile {
  try {
    const v = JSON.parse(readFileSync(path, 'utf8'));
    if (v && v.version === 1 && typeof v.files === 'object') return v as LockFile;
  } catch {
    // no lock yet
  }
  return { version: 1, files: {} };
}

/** Plans every file to write. Nothing touches the disk here; the CLI writes the result. */
export function compile(opts: CompileOptions): CompileResult {
  const base = opts.scope === 'user' ? opts.home : opts.root;
  const lockFile = lockPath(opts);
  const lock = readLock(lockFile);
  const nextLock: LockFile = { version: 1, files: {} };
  const key = (p: string) => relative(base, p).split('\\').join('/');
  const hookCommand = opts.hookCommand ?? 'secretguardian';
  const ctx: TargetContext = {
    policy: opts.policy,
    patterns: protectedPatterns(opts.policy),
    natives: nativeCommands(opts.policy),
    root: opts.root,
    home: opts.home,
    scope: opts.scope,
    base,
    hookCommand: (agent) => `${hookCommand} hook --agent ${agent}`,
    previous: (p, field) => lock.files[key(p)]?.[field] ?? [],
    remember: (p, field, values) => {
      const k = key(p);
      nextLock.files[k] = { ...(nextLock.files[k] ?? {}), [field]: values };
    },
  };
  const targets = opts.targets ? opts.targets.map(getTarget) : [...listTargets()];
  const files: PlannedFile[] = [];
  const notes: string[] = [];
  for (const t of targets) {
    const r = t.compile(ctx);
    files.push(...r.files);
    notes.push(...r.notes);
  }
  files.push({ path: lockFile, content: `${JSON.stringify(nextLock, null, 2)}\n`, agent: 'secretguardian', what: 'what SecretGuardian added, for the next compile' });
  return { files, notes };
}
