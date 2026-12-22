import { homedir } from 'node:os';
import { parseCommand } from 'secretguardian-hooks-core';
import type { Decision, HookEvent, ShellCommand, ShellLanguage } from 'secretguardian-hooks-core';
import { activeRules } from '../packs/index.js';
import type { ActiveRule, RuleContext } from '../packs/index.js';
import { gitSubcommand } from '../packs/helpers.js';
import { protectedPatterns } from '../policy/policy.js';
import type { CustomCommandRule, Policy, Severity } from '../policy/policy.js';
import { FileMatcher } from './files.js';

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
  'curl', 'wget', 'nc', 'ncat', 'socat', 'gpg', 'age',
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
    // python -c "print(open('.env').read())": check quoted paths inside inline code
    const inline = INLINE_CODE.get(name);
    if (inline) {
      const at = cmd.args.findIndex((a) => inline.has(a));
      const code = at >= 0 ? cmd.args[at + 1] : undefined;
      if (code) {
        const quoted = /(["'`])([^"'`\n]{1,300})\1/g;
        for (let m = quoted.exec(code); m; m = quoted.exec(code)) {
          const hit = m[2] ? this.matcher.match(m[2], cwd) : undefined;
          if (m[2] && hit) {
            out.push(this.fileFinding(m[2], hit.pattern, 'reading', cmd.raw));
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

  /** Checks a command line against file protection, the built-in packs and custom rules. */
  async checkCommand(command: string, cwd: string, shell: ShellLanguage = 'bash'): Promise<Finding[]> {
    const result = await parseCommand(command, shell);
    const ctx: RuleContext = { cwd, home: this.home, result };
    const findings: Finding[] = [];
    for (const cmd of result.commands) {
      findings.push(...this.commandFileFindings(cmd, cwd));
      for (const rule of this.rules) {
        if (rule.match?.(cmd, ctx)) {
          findings.push({ rule: rule.id, severity: rule.severity, message: `SecretGuardian: ${rule.en} / ${rule.es} [${rule.id}]`, command: cmd.raw });
        }
      }
      for (const [list, severity] of [[this.policy.commands.deny, 'deny'], [this.policy.commands.ask, 'ask']] as const) {
        for (const rule of list) {
          if (matchCustom(rule, cmd)) {
            const what = rule.prefix ?? rule.regex ?? '';
            findings.push({
              rule: 'custom',
              severity,
              message: `SecretGuardian: ${rule.reason ?? `"${what}" is not allowed by this project's policy / no está permitido por la política del proyecto`}`,
              command: cmd.raw,
            });
          }
        }
      }
    }
    for (const rule of this.rules) {
      if (rule.matchScript?.(ctx)) {
        findings.push({ rule: rule.id, severity: rule.severity, message: `SecretGuardian: ${rule.en} / ${rule.es} [${rule.id}]`, command });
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
