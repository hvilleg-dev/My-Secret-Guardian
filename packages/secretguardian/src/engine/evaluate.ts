import { homedir } from 'node:os';
import { basename, resolve } from 'node:path';
import picomatch from 'picomatch';
import { parseCommand } from 'secretguardian-hooks-core';
import type { Decision, HookEvent, ShellCommand, ShellLanguage } from 'secretguardian-hooks-core';
import { activeRules } from '../packs/index.js';
import type { ActiveRule, RuleContext } from '../packs/index.js';
import { gitSubcommand } from '../packs/helpers.js';
import { protectedPatterns } from '../policy/policy.js';
import type { CustomCommandRule, Policy, Severity } from '../policy/policy.js';
import { FileMatcher, listFiles } from './files.js';

export interface Finding {
  /** Rule id, `files.deny` for protected files, or `custom` for policy rules. */
  rule: string;
  severity: Severity;
  message: string;
  /** The command text the finding is about, when there is one. */
  command?: string;
}

export interface Verdict extends Decision {
  findings: Finding[];
}

/** Commands that print or copy a file's contents (bash and PowerShell, lowercase). */
const READERS = new Set([
  'cat', 'tac', 'less', 'more', 'most', 'head', 'tail', 'nl', 'bat', 'batcat', 'view', 'vi', 'vim', 'nvim', 'nano', 'emacs', 'ed',
  'grep', 'egrep', 'fgrep', 'rg', 'ag', 'ack', 'sed', 'awk', 'gawk', 'mawk', 'cut', 'sort', 'uniq', 'paste', 'column', 'tr',
  'base64', 'base32', 'xxd', 'od', 'hexdump', 'strings', 'iconv', 'cp', 'scp', 'rsync', 'tar', 'zip', 'gzip', '7z',
  'openssl', 'jq', 'yq', 'diff', 'cmp', 'comm', 'source', '.', 'xargs', 'dos2unix', 'look', 'fold', 'fmt', 'pr', 'rev',
  'curl', 'wget', 'nc', 'ncat', 'socat', 'gpg', 'age', 'dd', 'type',
  'get-content', 'select-string', 'copy-item', 'import-csv', 'format-hex', 'get-filehash', 'import-clixml',
]);

/** Commands whose file arguments we never treat as reads (listing, deleting, stat). */
const NON_READERS = new Set(['ls', 'stat', 'file', 'rm', 'touch', 'mkdir', 'chmod', 'chown', 'test', '[', 'echo', 'printf', 'get-childitem', 'remove-item', 'test-path']);

/** Interpreters that run code given inline (`python -c`, `node -e`...). */
const INLINE_CODE = new Map<string, Set<string>>([
  ['python', new Set(['-c'])], ['python3', new Set(['-c'])], ['py', new Set(['-c'])],
  ['node', new Set(['-e', '--eval', '-p', '--print'])], ['deno', new Set(['eval'])], ['bun', new Set(['-e', '--eval'])],
  ['ruby', new Set(['-e'])], ['perl', new Set(['-e', '-E'])], ['php', new Set(['-r'])],
]);

/** `find` actions that run another program on each match. */
const FIND_EXEC = new Set(['-exec', '-execdir', '-ok', '-okdir']);
/** `find` tests that filter by name or path. */
const FIND_NAME = new Set(['-name', '-iname', '-path', '-ipath', '-wholename', '-iwholename']);
/** Commands that change the folder for the rest of a command line. */
const CHANGE_DIR = new Set(['cd', 'pushd', 'chdir', 'set-location', 'push-location']);
/** PowerShell and .NET calls that read a file without a cmdlet. */
const DOTNET_READ = /\[(?:system\.)?io\.(?:file|streamreader)\]::|io\.streamreader|io\.filestream/i;
/** Shells that run a script given with `-c`. */
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'pwsh', 'powershell', 'cmd']);
/** Most folders a command line can `cd` into before we stop following them. */
const MAX_CWDS = 4;

const RECURSIVE_SEARCH = new Set(['grep', 'egrep', 'fgrep', 'rg', 'ag', 'ack', 'select-string']);

const CONFIG_ARG = /^--?[\w-]+=(.+)$/;

/** Turns an argument into the file paths it could name (`@.env`, `--file=.env`, `if=.env`). */
function candidatePaths(arg: string): string[] {
  const out = [arg];
  if (arg.startsWith('@')) out.push(arg.slice(1));
  const m = CONFIG_ARG.exec(arg);
  if (m?.[1]) out.push(m[1]);
  const kv = /^[a-z]+=(.+)$/i.exec(arg);
  if (kv?.[1]) out.push(kv[1]);
  // curl -F "file=@.env"
  const at = /=@(.+)$/.exec(arg);
  if (at?.[1]) out.push(at[1]);
  return out;
}

const hasGlob = (s: string) => /[*?[]/.test(s);

function worst(a: Severity | 'allow', b: Severity | 'allow'): Severity | 'allow' {
  if (a === 'deny' || b === 'deny') return 'deny';
  if (a === 'ask' || b === 'ask') return 'ask';
  return 'allow';
}

function matchCustom(rule: CustomCommandRule, cmd: ShellCommand): boolean {
  if (rule.prefix) {
    const want = rule.prefix.trim().split(/\s+/);
    const have = [cmd.name, ...cmd.args];
    if (want.length > 0 && want.every((t, i) => (i === 0 ? have[0] === t || cmd.canonical === t.toLowerCase() : have[i] === t))) return true;
  }
  if (rule.regex) {
    const re = new RegExp(rule.regex);
    if (re.test(cmd.raw) || re.test([cmd.name, ...cmd.args].join(' '))) return true;
  }
  return false;
}

/** Quoted strings in a piece of code (`'.env'`, `".env"`), used to spot paths inside inline code. */
function quotedStrings(code: string): string[] {
  const out: string[] = [];
  const quoted = /(["'`])([^"'`\n]{1,300})\1/g;
  for (let m = quoted.exec(code); m; m = quoted.exec(code)) if (m[2]) out.push(m[2]);
  return out;
}

interface FindParts {
  /** Folders find starts from (`.` when none is given). */
  starts: string[];
  /** `-name` / `-path` filters; `path` is true for the path-based tests. */
  names: { value: string; path: boolean }[];
  /** Program run by `-exec`, `-execdir`, `-ok` or `-okdir`, lowercased basename. */
  exec?: string;
}

/** Splits `find [-H|-L|-P] start... tests... -exec prog {} ;` into its parts. */
function findParts(cmd: ShellCommand): FindParts {
  const a = cmd.args;
  let i = 0;
  while (i < a.length && /^-(H|L|P|D|O\d*)$/.test(a[i] ?? '')) i += a[i] === '-D' ? 2 : 1;
  const starts: string[] = [];
  while (i < a.length && !/^[-(!]/.test(a[i] ?? '')) starts.push(a[i++] ?? '');
  const names: FindParts['names'] = [];
  let exec: string | undefined;
  for (; i < a.length; i++) {
    const x = a[i] ?? '';
    const next = a[i + 1];
    if (FIND_NAME.has(x) && next !== undefined) names.push({ value: next, path: !x.endsWith('name') });
    else if (FIND_EXEC.has(x) && exec === undefined && next) exec = basename(next).toLowerCase();
  }
  return { starts: starts.length > 0 ? starts : ['.'], names, exec };
}

/** The folder a `cd`-like command moves to, `~` for a bare `cd`, undefined when we can't tell. */
function cdTarget(cmd: ShellCommand): string | undefined {
  const name = (cmd.canonical ?? cmd.name).toLowerCase();
  if (!CHANGE_DIR.has(name)) return undefined;
  const pathAt = cmd.args.findIndex((a) => /^-(path|literalpath)$/i.test(a));
  if (pathAt >= 0) return cmd.args[pathAt + 1];
  const pos = cmd.args.filter((a) => !a.startsWith('-'));
  if (pos.length === 0) return name === 'cd' && cmd.args.length === 0 ? '~' : undefined;
  return pos[0];
}

export class Evaluator {
  readonly matcher: FileMatcher;
  readonly rules: ActiveRule[];

  constructor(
    readonly policy: Policy,
    readonly projectRoot: string,
    readonly home: string = homedir(),
  ) {
    this.matcher = new FileMatcher(protectedPatterns(policy), policy.files.allow, projectRoot, home);
    this.rules = activeRules(policy.packs, policy.commands.disable, policy.commands.severity);
  }

  private fileFinding(path: string, pattern: string, verb: string, command?: string): Finding {
    return {
      rule: 'files.deny',
      severity: 'deny',
      message: `SecretGuardian: ${verb} "${path}" is blocked (protected by "${pattern}") / bloqueado: "${path}" es un archivo protegido`,
      command,
    };
  }

  /** Checks file paths a tool is about to read or change. */
  checkPaths(paths: string[], globs: string[], cwd: string, verb = 'reading'): Finding[] {
    const out: Finding[] = [];
    for (const p of paths) {
      const m = this.matcher.match(p, cwd);
      if (m) out.push(this.fileFinding(p, m.pattern, verb));
      else if (this.policy.hook.block_recursive_search) {
        const hit = this.matcher.firstProtectedUnder(p, cwd);
        if (hit && hit.file !== '') out.push(this.fileFinding(`${p}/${hit.file}`, hit.match.pattern, 'searching'));
      }
    }
    for (const g of globs) {
      const m = this.matcher.match(g, cwd) ?? this.matcher.globHits(g, cwd);
      if (m) out.push(this.fileFinding(g, m.pattern, 'matching'));
    }
    return out;
  }

  private commandFileFindings(cmd: ShellCommand, cwd: string): Finding[] {
    const out: Finding[] = [];
    const name = cmd.canonical ?? cmd.name;
    // Input redirects read the file whatever the command is: `cmd < .env`
    for (const r of cmd.redirects) {
      if (r.op === '<' || r.op === '<>' || r.op === '0<') {
        const m = this.matcher.match(r.target, cwd);
        if (m) out.push(this.fileFinding(r.target, m.pattern, 'reading', cmd.raw));
      } else if (/^(\d?>|>>|&>|>\||\d>>)/.test(r.op) && !r.target.startsWith('&')) {
        const m = this.matcher.match(r.target, cwd);
        if (m) out.push(this.fileFinding(r.target, m.pattern, 'overwriting', cmd.raw));
      }
    }
    if (name === 'git' && !this.policy.hook.strict_reads) {
      // `git show HEAD:.env`, `git diff -- .env` print file contents
      const sub = gitSubcommand(cmd);
      if (!sub || !['show', 'diff', 'log', 'blame', 'cat-file', 'grep'].includes(sub[0] ?? '')) return out;
      for (const a of sub.slice(1)) {
        const path = a.includes(':') ? a.slice(a.indexOf(':') + 1) : a;
        const m = path ? this.matcher.match(path, cwd) : undefined;
        if (m) out.push(this.fileFinding(path, m.pattern, 'reading', cmd.raw));
      }
      return out;
    }
    // find . -name .env -exec cat {} \;
    if (name === 'find') {
      const { exec } = findParts(cmd);
      if (exec && (READERS.has(exec) || INLINE_CODE.has(exec))) {
        const hit = this.findHits(cmd, cwd);
        if (hit) out.push(this.fileFinding(hit.file, hit.pattern, 'reading', cmd.raw));
      }
    }
    // python -c "print(open('.env').read())": check quoted paths inside inline code
    const inline = INLINE_CODE.get(name);
    if (inline) {
      const at = cmd.args.findIndex((a) => inline.has(a));
      const code = at >= 0 ? cmd.args[at + 1] : undefined;
      if (code) {
        for (const q of quotedStrings(code)) {
          const hit = this.matcher.match(q, cwd);
          if (hit) {
            out.push(this.fileFinding(q, hit.pattern, 'reading', cmd.raw));
            break;
          }
        }
      }
    }
    if (NON_READERS.has(name) && !this.policy.hook.strict_reads) return out;
    const reader = READERS.has(name) || this.policy.hook.strict_reads;
    if (!reader) return out;
    for (const arg of cmd.args) {
      for (const p of candidatePaths(arg)) {
        if (!p || (p.startsWith('-') && p === arg) || /^[a-z][a-z0-9+.-]*:\/\//i.test(p)) continue;
        const m = this.matcher.match(p, cwd) ?? (hasGlob(p) ? this.matcher.globHits(p, cwd) : undefined);
        if (m) {
          out.push(this.fileFinding(p, m.pattern, 'reading', cmd.raw));
          break;
        }
      }
    }
    if (this.policy.hook.block_recursive_search && RECURSIVE_SEARCH.has(name)) {
      const recursive = name === 'rg' || name === 'ag' || name === 'ack' || cmd.args.some((a) => /^-[a-zA-Z]*[rR]/.test(a) || a === '--recursive' || /^-recurse$/i.test(a));
      if (recursive) {
        const dirs = cmd.args.filter((a) => !a.startsWith('-')).slice(1);
        for (const d of dirs.length > 0 ? dirs : ['.']) {
          const hit = this.matcher.firstProtectedUnder(d, cwd);
          if (hit) {
            out.push(this.fileFinding(hit.file, hit.match.pattern, 'searching a folder with', cmd.raw));
            break;
          }
        }
      }
    }
    return out;
  }

  /**
   * The first protected file a `find` command would hand to its `-exec` program or print
   * into a pipe: a protected starting folder, a file that matches its `-name`/`-path`
   * tests, or, with no tests, any protected file under the starting folder.
   */
  private findHits(cmd: ShellCommand, cwd: string): { file: string; pattern: string } | undefined {
    const { starts, names } = findParts(cmd);
    const opts = { dot: true, nocase: process.platform === 'win32' };
    const tests = names.map((n) => ({ path: n.path, test: picomatch(n.value.replace(/^\.\//, ''), opts) }));
    for (const start of starts) {
      const direct = this.matcher.match(start, cwd);
      if (direct) return { file: start, pattern: direct.pattern };
      if (tests.length === 0) {
        const hit = this.matcher.firstProtectedUnder(start, cwd);
        if (hit) return { file: hit.file, pattern: hit.match.pattern };
        continue;
      }
      const abs = this.matcher.resolvePath(start, cwd);
      // `-name .env` names a protected file even when none exists on disk yet
      for (const n of names) {
        if (n.path || /[*?[]/.test(n.value)) continue;
        const m = this.matcher.match(n.value, abs);
        if (m) return { file: n.value, pattern: m.pattern };
      }
      for (const rel of listFiles(abs, 8, 5000)) {
        const shown = `${start.replace(/\/$/, '')}/${rel}`;
        const ok = tests.some((t) => (t.path ? t.test(shown) || t.test(rel) : t.test(basename(rel))));
        if (!ok) continue;
        const m = this.matcher.match(resolve(abs, rel), cwd);
        if (m) return { file: rel, pattern: m.pattern };
      }
    }
    return undefined;
  }

  /** A protected file that a command prints or lists by name (`ls .env*`, `echo .env`, `find -name .env`). */
  private listedProtected(cmd: ShellCommand, cwd: string): { file: string; pattern: string } | undefined {
    if (cmd.name === 'find') return this.findHits(cmd, cwd);
    for (const arg of cmd.args) {
      if (arg.startsWith('-') || /^[a-z][a-z0-9+.-]*:\/\//i.test(arg)) continue;
      const m = this.matcher.match(arg, cwd) ?? (hasGlob(arg) ? this.matcher.globHits(arg, cwd) : undefined);
      if (m) return { file: arg, pattern: m.pattern };
    }
    return undefined;
  }

  /** `ls .env* | xargs cat`: file names fed through a pipe into a reader run by xargs. */
  private pipelineFindings(commands: ShellCommand[], cwds: string[]): Finding[] {
    const out: Finding[] = [];
    const byPipe = new Map<number, ShellCommand[]>();
    for (const c of commands) {
      if (c.pipeline === undefined) continue;
      byPipe.set(c.pipeline, [...(byPipe.get(c.pipeline) ?? []), c]);
    }
    for (const list of byPipe.values()) {
      const sorted = [...list].sort((a, b) => (a.pipelineIndex ?? 0) - (b.pipelineIndex ?? 0));
      sorted.forEach((c, k) => {
        const name = c.canonical ?? c.name;
        if (k === 0 || !c.via.includes('xargs')) return;
        // xargs sh -c 'cat "$1"': the reader sits one level deeper, inside the shell's script
        const readsInside =
          SHELLS.has(name) &&
          commands.some((d) => d.via.length > c.via.length && c.via.every((v, i) => d.via[i] === v) && READERS.has(d.canonical ?? d.name));
        if (!(READERS.has(name) || INLINE_CODE.has(name) || readsInside)) return;
        for (const up of sorted.slice(0, k)) {
          for (const dir of cwds) {
            const hit = this.listedProtected(up, dir);
            if (hit) {
              out.push(this.fileFinding(hit.file, hit.pattern, 'reading', `${up.raw} | ${c.raw}`));
              return;
            }
          }
        }
      });
    }
    return out;
  }

  /** `[IO.File]::ReadAllText(".env")` and other .NET reads in PowerShell code. */
  private dotnetFindings(command: string, cwds: string[]): Finding[] {
    if (!DOTNET_READ.test(command)) return [];
    for (const q of quotedStrings(command)) {
      for (const dir of cwds) {
        const m = this.matcher.match(q, dir);
        if (m) return [this.fileFinding(q, m.pattern, 'reading', command)];
      }
    }
    return [];
  }

  /** Folders the rest of the command line may run in after `cmd` (it may be a `cd`). */
  private nextCwds(cmd: ShellCommand, cwds: string[]): string[] {
    const target = cdTarget(cmd);
    if (target === undefined || target === '-' || (cmd.dynamic && !/^(\$HOME|\$\{HOME\}|\$env:(USERPROFILE|HOME))/i.test(target))) return cwds;
    const next = [...new Set([...cwds, ...cwds.map((c) => this.matcher.resolvePath(target, c))])];
    // keep the folder the command started in, plus the most recent ones
    return next.length > MAX_CWDS ? [next[0] ?? cwds[0] ?? '', ...next.slice(-(MAX_CWDS - 1))] : next;
  }

  /** Checks a command line against file protection, the built-in packs and custom rules. */
  async checkCommand(command: string, cwd: string, shell: ShellLanguage = 'bash'): Promise<Finding[]> {
    const result = await parseCommand(command, shell);
    const ctx: RuleContext = { cwd, home: this.home, result };
    const findings: Finding[] = [];
    const seen = new Set<string>();
    const add = (f: Finding) => {
      const key = `${f.rule}\0${f.message}\0${f.command ?? ''}`;
      if (!seen.has(key)) {
        seen.add(key);
        findings.push(f);
      }
    };
    // `cd config && cat production.yml`: check each command from every folder it may run in
    let cwds = [cwd];
    const allCwds = new Set(cwds);
    for (const cmd of result.commands) {
      for (const dir of cwds) {
        const dirCtx: RuleContext = dir === cwd ? ctx : { ...ctx, cwd: dir };
        for (const f of this.commandFileFindings(cmd, dir)) add(f);
        for (const rule of this.rules) {
          if (rule.match?.(cmd, dirCtx)) {
            add({ rule: rule.id, severity: rule.severity, message: `SecretGuardian: ${rule.en} / ${rule.es} [${rule.id}]`, command: cmd.raw });
          }
        }
      }
      for (const [list, severity] of [[this.policy.commands.deny, 'deny'], [this.policy.commands.ask, 'ask']] as const) {
        for (const rule of list) {
          if (matchCustom(rule, cmd)) {
            const what = rule.prefix ?? rule.regex ?? '';
            add({
              rule: 'custom',
              severity,
              message: `SecretGuardian: ${rule.reason ?? `"${what}" is not allowed by this project's policy / no está permitido por la política del proyecto`}`,
              command: cmd.raw,
            });
          }
        }
      }
      cwds = this.nextCwds(cmd, cwds);
      for (const c of cwds) allCwds.add(c);
    }
    for (const f of this.pipelineFindings(result.commands, [...allCwds])) add(f);
    for (const f of this.dotnetFindings(command, [...allCwds])) add(f);
    for (const rule of this.rules) {
      if (rule.matchScript?.(ctx)) {
        add({ rule: rule.id, severity: rule.severity, message: `SecretGuardian: ${rule.en} / ${rule.es} [${rule.id}]`, command });
      }
    }
    if (result.hasErrors && findings.length === 0 && this.policy.hook.on_parse_error !== 'allow') {
      findings.push({
        rule: 'parse-error',
        severity: this.policy.hook.on_parse_error,
        message: 'SecretGuardian: this command could not be fully parsed / no se pudo analizar el comando completo',
        command,
      });
    }
    return findings;
  }

  /** Decides what to do with one hook event. */
  async evaluate(event: Pick<HookEvent, 'kind' | 'command' | 'shell' | 'filePaths' | 'globs' | 'cwd'>): Promise<Verdict> {
    let findings: Finding[] = [];
    if (event.kind === 'shell' && event.command) {
      findings = await this.checkCommand(event.command, event.cwd, event.shell);
    } else if (event.kind === 'read' || event.kind === 'write' || event.kind === 'other') {
      findings = this.checkPaths(event.filePaths, event.globs, event.cwd, event.kind === 'write' ? 'changing' : 'reading');
    }
    return verdictOf(findings);
  }
}

export function verdictOf(findings: Finding[]): Verdict {
  const action = findings.reduce<Severity | 'allow'>((acc, f) => worst(acc, f.severity), 'allow');
  if (action === 'allow') return { action, findings };
  const messages = [...new Set(findings.filter((f) => f.severity === action).map((f) => f.message))];
  return { action, reason: messages.join('\n'), findings };
}
