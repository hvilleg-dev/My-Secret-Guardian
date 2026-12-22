/** Small helpers shared by rule packs. Keep them pure and documented: packs are written by contributors. */
import { dirname, resolve, sep } from 'node:path';
import type { ShellCommand } from 'secretguardian-hooks-core';
import type { RuleContext } from './types.js';

/** True when combined short flags contain one of `letters` (`-rf` has r and f). */
export function hasShortFlag(args: string[], letters: string): boolean {
  return args.some((a) => /^-[A-Za-z]+$/.test(a) && [...letters].some((l) => a.slice(1).includes(l)));
}

/** True when one of the flags is present, including `--flag=value`. */
export function hasFlag(args: string[], ...flags: string[]): boolean {
  return args.some((a) => flags.includes(a) || flags.some((f) => f.startsWith('--') && a.startsWith(`${f}=`)));
}

/** Arguments that are not options (everything after `--` counts as positional). */
export function positional(args: string[]): string[] {
  const out: string[] = [];
  let afterDashDash = false;
  for (const a of args) {
    if (afterDashDash) out.push(a);
    else if (a === '--') afterDashDash = true;
    else if (!a.startsWith('-') || a === '-') out.push(a);
  }
  return out;
}

export const isRecursive = (args: string[]): boolean => hasShortFlag(args, 'rR') || hasFlag(args, '--recursive');

const SYSTEM_DIRS = [
  '/bin', '/boot', '/dev', '/etc', '/home', '/lib', '/lib32', '/lib64', '/opt', '/proc', '/root',
  '/sbin', '/srv', '/sys', '/usr', '/var', '/System', '/Library', '/Users', '/Applications', '/private',
];

const WINDOWS_CRITICAL = /^[a-z]:[\\/]?(\*|windows|program files( \(x86\))?|users|programdata)?[\\/]?$/i;

function expandHome(p: string, home: string): string {
  if (p === '~' || p === '$HOME' || p === '${HOME}' || /^\$env:(USERPROFILE|HOME)$/i.test(p)) return home;
  const m = /^(~|\$HOME|\$\{HOME\}|\$env:(?:USERPROFILE|HOME))([/\\].*)$/i.exec(p);
  if (m) return home + (m[2] ?? '');
  return p;
}

/**
 * True when deleting or chmod-ing `target` recursively would hit the system, the home
 * folder, the current folder or one of its parents.
 */
export function isCriticalTarget(target: string, ctx: Pick<RuleContext, 'cwd' | 'home'>): boolean {
  const raw = target.trim();
  if (raw === '' || raw === '*' || raw === '.*' || raw === '/*' || raw === '~/*' || raw === './*') return true;
  if (WINDOWS_CRITICAL.test(raw)) return true;
  const withoutGlob = raw.replace(/[/\\]\*$/, '');
  const expanded = expandHome(withoutGlob, ctx.home);
  if (/^[a-z]:/i.test(expanded)) return WINDOWS_CRITICAL.test(expanded);
  const abs = resolve(ctx.cwd, expanded);
  const norm = abs.length > 1 && abs.endsWith(sep) ? abs.slice(0, -1) : abs;
  if (norm === '/' || norm === resolve(ctx.home)) return true;
  if (SYSTEM_DIRS.includes(norm)) return true;
  let dir = resolve(ctx.cwd);
  for (;;) {
    if (dir === norm) return true;
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return false;
}

const GIT_GLOBAL_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env']);

/** `git -C repo -c x=y push ...` -> `['push', ...]`; undefined when the command is not git. */
export function gitSubcommand(cmd: ShellCommand): string[] | undefined {
  if (cmd.name !== 'git' && cmd.name !== 'git.exe') return undefined;
  const a = cmd.args;
  let i = 0;
  while (i < a.length) {
    const x = a[i] ?? '';
    if (GIT_GLOBAL_WITH_VALUE.has(x)) i += 2;
    else if (x.startsWith('-')) i += 1;
    else break;
  }
  return a.slice(i);
}

/** Name to compare against: the PowerShell cmdlet for aliases, otherwise the command name. */
export const nameOf = (cmd: ShellCommand): string => cmd.canonical ?? cmd.name;
