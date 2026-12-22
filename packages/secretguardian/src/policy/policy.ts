import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { BUILTIN_PACKS, packFiles } from '../packs/index.js';
import type { Severity } from '../packs/index.js';

export type { Severity };

export interface CustomCommandRule {
  /** Command prefix, matched token by token after `sudo`/`env`/... are peeled off. */
  prefix?: string;
  /** Regular expression tested against the raw text of each command. */
  regex?: string;
  reason?: string;
}

export interface Policy {
  version: 1;
  /** Rule packs to enable (see `secretguardian rules`). */
  packs: string[];
  files: {
    /** Extra gitignore-style patterns for files agents must not read or change (packs add their own). */
    deny: string[];
    /** Exceptions to `deny` (e.g. `.env.example`). */
    allow: string[];
  };
  commands: {
    /** Rule ids to turn off. */
    disable: string[];
    /** Change a built-in rule's severity. */
    severity: Record<string, Severity>;
    deny: CustomCommandRule[];
    ask: CustomCommandRule[];
  };
  hook: {
    /** Block any command that names a protected file, not only known readers like `cat`. */
    strict_reads: boolean;
    /** Block recursive searches (`grep -r`, Grep tool on a folder) when the folder holds protected files. */
    block_recursive_search: boolean;
    /** What to do when a command cannot be parsed cleanly. */
    on_parse_error: 'allow' | 'ask' | 'deny';
  };
}

export const POLICY_FILE_NAMES = ['.secretguardian.yml', '.secretguardian.yaml', 'secretguardian.yml'];

export const DEFAULT_POLICY: Policy = {
  version: 1,
  packs: [...BUILTIN_PACKS],
  files: {
    deny: [],
    allow: ['.env.example', '.env.sample', '.env.template', '*.pub'],
  },
  commands: {
    disable: [],
    severity: {},
    deny: [],
    ask: [],
  },
  hook: {
    strict_reads: false,
    block_recursive_search: false,
    on_parse_error: 'allow',
  },
};

/** Every protected pattern: the enabled packs' patterns plus the policy's own. */
export function protectedPatterns(policy: Policy): string[] {
  return [...new Set([...packFiles(policy.packs), ...policy.files.deny])];
}

/** Text written by `secretguardian init`. Comments are bilingual on purpose. */
export const DEFAULT_POLICY_YAML = `# SecretGuardian policy · Política del Guardián de Secretos
# Docs: https://github.com/hvilleg-dev/secret-guardian-guardian-de-secretos/blob/main/docs/policy.md
version: 1

# Rule packs · Paquetes de reglas (secretguardian rules)
packs: [${BUILTIN_PACKS.join(', ')}]

files:
  # Extra files agents must not read or change (gitignore syntax, ~ = your home folder).
  # The "secrets" pack already protects .env, private keys and cloud credentials.
  # Archivos extra que los agentes no pueden leer ni cambiar. El paquete "secrets" ya protege .env y llaves.
  deny: []
  #  - "config/production.yml"
  # Exceptions · Excepciones
  allow:
${DEFAULT_POLICY.files.allow.map((p) => `    - "${p}"`).join('\n')}

commands:
  # Turn off a rule by id · Desactiva una regla por su id
  disable: []
  # Change a rule's severity (deny | ask) · Cambia la severidad de una regla
  severity: {}
  # Your own rules · Tus propias reglas
  deny: []
  #  - prefix: "npm publish"
  #    reason: "Publishing is done by a person / Publicar lo hace una persona"
  ask: []

hook:
  # Also block commands that only mention a protected file · Bloquear también comandos que solo nombran un archivo protegido
  strict_reads: false
  # Block grep -r and similar over folders with protected files · Bloquear búsquedas recursivas en carpetas con archivos protegidos
  block_recursive_search: false
  # allow | ask | deny when a command cannot be parsed · qué hacer si un comando no se puede analizar
  on_parse_error: allow
`;

export class PolicyError extends Error {}

function asStringArray(v: unknown, where: string): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) {
    throw new PolicyError(`${where} must be a list of strings`);
  }
  return v as string[];
}

function asRules(v: unknown, where: string): CustomCommandRule[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new PolicyError(`${where} must be a list`);
  return v.map((item, i) => {
    if (typeof item === 'string') return { prefix: item };
    if (typeof item !== 'object' || item === null) throw new PolicyError(`${where}[${i}] must be a string or an object`);
    const o = item as Record<string, unknown>;
    if (typeof o.prefix !== 'string' && typeof o.regex !== 'string') {
      throw new PolicyError(`${where}[${i}] needs "prefix" or "regex"`);
    }
    if (typeof o.regex === 'string') {
      try {
        new RegExp(o.regex);
      } catch {
        throw new PolicyError(`${where}[${i}].regex is not a valid regular expression`);
      }
    }
    return {
      prefix: typeof o.prefix === 'string' ? o.prefix : undefined,
      regex: typeof o.regex === 'string' ? o.regex : undefined,
      reason: typeof o.reason === 'string' ? o.reason : undefined,
    };
  });
}

/** Validates a parsed policy object and fills in defaults for anything left out. */
export function normalizePolicy(input: unknown): Policy {
  if (input === null || input === undefined) return structuredClone(DEFAULT_POLICY);
  if (typeof input !== 'object' || Array.isArray(input)) throw new PolicyError('policy must be a mapping');
  const o = input as Record<string, unknown>;
  if (o.version !== undefined && o.version !== 1) throw new PolicyError(`unsupported policy version ${String(o.version)}`);
  const files = (o.files ?? {}) as Record<string, unknown>;
  const commands = (o.commands ?? {}) as Record<string, unknown>;
  const hook = (o.hook ?? {}) as Record<string, unknown>;
  const severity: Record<string, Severity> = {};
  if (commands.severity && typeof commands.severity === 'object') {
    for (const [k, v] of Object.entries(commands.severity as Record<string, unknown>)) {
      if (v !== 'deny' && v !== 'ask') throw new PolicyError(`commands.severity.${k} must be "deny" or "ask"`);
      severity[k] = v;
    }
  }
  const onParseError = hook.on_parse_error ?? DEFAULT_POLICY.hook.on_parse_error;
  if (onParseError !== 'allow' && onParseError !== 'ask' && onParseError !== 'deny') {
    throw new PolicyError('hook.on_parse_error must be allow, ask or deny');
  }
  const packs = o.packs === undefined ? [...DEFAULT_POLICY.packs] : asStringArray(o.packs, 'packs');
  const unknown = packs.filter((p) => !BUILTIN_PACKS.includes(p));
  if (unknown.length > 0) throw new PolicyError(`unknown pack(s): ${unknown.join(', ')}. Known: ${BUILTIN_PACKS.join(', ')}`);
  return {
    version: 1,
    packs,
    files: {
      deny: asStringArray(files.deny, 'files.deny'),
      allow: files.allow === undefined ? [...DEFAULT_POLICY.files.allow] : asStringArray(files.allow, 'files.allow'),
    },
    commands: {
      disable: asStringArray(commands.disable, 'commands.disable'),
      severity,
      deny: asRules(commands.deny, 'commands.deny'),
      ask: asRules(commands.ask, 'commands.ask'),
    },
    hook: {
      strict_reads: hook.strict_reads === true,
      block_recursive_search: hook.block_recursive_search === true,
      on_parse_error: onParseError,
    },
  };
}

export function parsePolicy(text: string): Policy {
  let data: unknown;
  try {
    data = parseYaml(text);
  } catch (err) {
    throw new PolicyError(`policy is not valid YAML: ${err instanceof Error ? err.message : String(err)}`);
  }
  return normalizePolicy(data);
}

export interface LoadedPolicy {
  policy: Policy;
  /** File the policy came from, or undefined for the built-in default. */
  path?: string;
  /** Folder that holds the policy file: the project root for path patterns. */
  root: string;
}

/** Finds the nearest policy file from `cwd` upwards, then `~/.secretguardian.yml`, else the default. */
export function findPolicyFile(cwd: string, home = homedir()): string | undefined {
  let dir = resolve(cwd);
  for (;;) {
    for (const name of POLICY_FILE_NAMES) {
      const p = join(dir, name);
      if (existsSync(p)) return p;
    }
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  for (const name of POLICY_FILE_NAMES) {
    const p = join(home, name);
    if (existsSync(p)) return p;
  }
  return undefined;
}

/** Finds the project root: the nearest folder with a policy file or `.git`, else `cwd`. */
export function findProjectRoot(cwd: string): string {
  let dir = resolve(cwd);
  for (;;) {
    if (POLICY_FILE_NAMES.some((n) => existsSync(join(dir, n))) || existsSync(join(dir, '.git'))) return dir;
    const up = dirname(dir);
    if (up === dir) return resolve(cwd);
    dir = up;
  }
}

export function loadPolicy(cwd: string, home = homedir()): LoadedPolicy {
  const path = findPolicyFile(cwd, home);
  if (!path) return { policy: structuredClone(DEFAULT_POLICY), root: findProjectRoot(cwd) };
  const root = dirname(path) === resolve(home) ? findProjectRoot(cwd) : dirname(path);
  return { policy: parsePolicy(readFileSync(path, 'utf8')), path, root };
}
