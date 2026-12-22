#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { runHook } from 'secretguardian-hooks-core';
import type { ShellLanguage } from 'secretguardian-hooks-core';
import { compile } from './compile.js';
import { Evaluator } from './engine/evaluate.js';
import { listPacks } from './packs/index.js';
import { DEFAULT_POLICY_YAML, loadPolicy, PolicyError, protectedPatterns } from './policy/policy.js';
import { codexProfileSnippet, listTargets } from './targets/index.js';
import type { Scope } from './targets/index.js';
import { formatReport, verify } from './verify.js';

const VERSION = '0.1.0';

const HELP = `SecretGuardian ${VERSION} · keeps AI coding agents away from secrets / el Guardián de Secretos para agentes de IA

Usage / Uso:
  secretguardian init [--force]           Write .secretguardian.yml with safe defaults / crea la política
  secretguardian compile [options]               Write each agent's native rules + hook / genera reglas nativas y hooks
      --target <ids>     claude-code,codex,cursor,gemini-cli (default: all)
      --scope <s>        project (default) | user (~/.claude, ~/.codex, ~/.cursor, ~/.gemini)
      --hook-command <c> command that runs the CLI (default: secretguardian)
      --dry-run          print what would change / muestra los cambios sin escribir
  secretguardian verify [--json]          Which protected files each agent can see / qué ve cada agente
  secretguardian check [--shell powershell] -- <command>
                                          Test a command against the policy / prueba un comando
  secretguardian hook --agent <id>        Run as an agent hook (reads JSON on stdin)
  secretguardian rules                    List rule packs and rules / lista paquetes y reglas
  secretguardian print codex-profile      Codex permission profile for ~/.codex/config.toml

Exit codes for check: 0 allow, 1 ask, 2 deny.`;

function fail(message: string, code = 1): never {
  process.stderr.write(`secretguardian: ${message}\n`);
  process.exit(code);
}

function parseTargets(value: string | undefined): string[] | undefined {
  if (!value || value === 'all') return undefined;
  const known = listTargets().map((t) => t.id);
  return value.split(',').map((raw) => {
    const t = raw.trim() === 'gemini' ? 'gemini-cli' : raw.trim() === 'claude' ? 'claude-code' : raw.trim();
    if (!known.includes(t)) fail(`unknown target "${raw}". Use ${known.join(', ')}`);
    return t;
  });
}

function load(cwd: string) {
  try {
    return loadPolicy(cwd);
  } catch (err) {
    if (err instanceof PolicyError) fail(`invalid policy: ${err.message}`);
    throw err;
  }
}

async function main(argv: string[]): Promise<number> {
  const [cmd, ...rest] = argv;
  const cwd = process.cwd();
  const home = homedir();

  switch (cmd) {
    case undefined:
    case '-h':
    case '--help':
    case 'help':
      process.stdout.write(`${HELP}\n`);
      return 0;
    case '-v':
    case '--version':
      process.stdout.write(`${VERSION}\n`);
      return 0;

    case 'init': {
      const { values } = parseArgs({ args: rest, options: { force: { type: 'boolean' } } });
      const path = join(cwd, '.secretguardian.yml');
      if (existsSync(path) && !values.force) fail('.secretguardian.yml already exists (use --force to replace it / usa --force para reemplazarlo)');
      writeFileSync(path, DEFAULT_POLICY_YAML);
      process.stdout.write('Created .secretguardian.yml. Next: secretguardian compile / Creado. Siguiente: secretguardian compile\n');
      return 0;
    }

    case 'compile': {
      const { values } = parseArgs({
        args: rest,
        options: {
          target: { type: 'string' },
          scope: { type: 'string', default: 'project' },
          'hook-command': { type: 'string', default: 'secretguardian' },
          'dry-run': { type: 'boolean' },
        },
      });
      const scope = values.scope as Scope;
      if (scope !== 'project' && scope !== 'user') fail('--scope must be project or user');
      const loaded = load(cwd);
      let result;
      try {
        result = compile({
          policy: loaded.policy,
          root: loaded.root,
          home,
          scope,
          targets: parseTargets(values.target),
          hookCommand: values['hook-command'] ?? 'secretguardian',
        });
      } catch (err) {
        fail(err instanceof Error ? err.message : String(err));
      }
      const base = scope === 'user' ? home : loaded.root;
      for (const f of result.files) {
        const shown = scope === 'user' ? `~/${relative(home, f.path)}` : relative(base, f.path);
        const current = existsSync(f.path) ? readFileSync(f.path, 'utf8') : undefined;
        const state = current === undefined ? 'new' : current === f.content ? 'same' : 'updated';
        if (!values['dry-run'] && state !== 'same') {
          mkdirSync(dirname(f.path), { recursive: true });
          writeFileSync(f.path, f.content);
        }
        process.stdout.write(`${values['dry-run'] ? '[dry-run] ' : ''}${state.padEnd(8)} ${shown}  (${f.agent}: ${f.what})\n`);
      }
      if (result.notes.length > 0) process.stdout.write(`\n${result.notes.map((n) => `- ${n}`).join('\n')}\n`);
      if (!loaded.path) process.stdout.write('\nNo .secretguardian.yml found: used the built-in default. / Se usó la política por defecto.\n');
      return 0;
    }

    case 'verify': {
      const { values } = parseArgs({ args: rest, options: { json: { type: 'boolean' } } });
      const loaded = load(cwd);
      const report = verify(loaded.policy, loaded.root, home, loaded.path);
      process.stdout.write(values.json ? `${JSON.stringify(report, null, 2)}\n` : `${formatReport(report)}\n`);
      return 0;
    }

    case 'check': {
      const { values, positionals } = parseArgs({
        args: rest,
        options: { shell: { type: 'string', default: 'bash' }, json: { type: 'boolean' } },
        allowPositionals: true,
      });
      const command = positionals.join(' ');
      if (!command) fail('give a command: secretguardian check -- "cat .env"');
      const shell = (values.shell === 'pwsh' ? 'powershell' : values.shell) as ShellLanguage;
      const loaded = load(cwd);
      const verdict = await new Evaluator(loaded.policy, loaded.root, home).evaluate({
        kind: 'shell',
        command,
        shell,
        filePaths: [],
        globs: [],
        cwd,
      });
      if (values.json) process.stdout.write(`${JSON.stringify(verdict, null, 2)}\n`);
      else process.stdout.write(`${verdict.action.toUpperCase()}${verdict.reason ? `\n${verdict.reason}` : ''}\n`);
      return verdict.action === 'allow' ? 0 : verdict.action === 'ask' ? 1 : 2;
    }

    case 'hook': {
      const { values } = parseArgs({ args: rest, options: { agent: { type: 'string' } } });
      const agent = values.agent;
      return runHook(
        async (event) => {
          const loaded = loadPolicy(event.cwd);
          return new Evaluator(loaded.policy, loaded.root, home).evaluate(event);
        },
        { agent, onError: 'deny' },
      );
    }

    case 'rules': {
      for (const p of listPacks()) {
        process.stdout.write(`\n[${p.id}] ${p.en}\n        ${p.es}\n`);
        if (p.files?.length) process.stdout.write(`  files: ${p.files.join('  ')}\n`);
        for (const r of p.rules) process.stdout.write(`  ${r.severity.padEnd(5)} ${r.id}: ${r.en} / ${r.es}\n`);
      }
      return 0;
    }

    case 'print': {
      if (rest[0] !== 'codex-profile') fail('usage: secretguardian print codex-profile');
      process.stdout.write(codexProfileSnippet(protectedPatterns(load(cwd).policy)));
      return 0;
    }

    default:
      fail(`unknown command "${cmd}". Run secretguardian --help`);
  }
}

// `secretguardian rules | head` closes the pipe early: that is not an error.
process.stdout.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EPIPE') process.exit(0);
  throw err;
});

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => fail(err instanceof Error ? (err.stack ?? err.message) : String(err), 3),
);
