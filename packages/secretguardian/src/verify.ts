import { existsSync } from 'node:fs';
import { join } from 'node:path';
import picomatch from 'picomatch';
import { FileMatcher, listFiles } from './engine/files.js';
import { protectedPatterns } from './policy/policy.js';
import type { Policy } from './policy/policy.js';
import { listTargets } from './targets/index.js';
import type { AgentLayers } from './targets/index.js';

export type Visibility = 'blocked' | 'partial' | 'visible';

export interface VerifyReport {
  root: string;
  policyPath?: string;
  agents: Record<string, AgentLayers>;
  /** Number of protected patterns in effect. */
  patternCount: number;
  files: { path: string; pattern: string; agents: Record<string, Visibility> }[];
  /** Files that look like secrets but no pattern covers. */
  uncovered: string[];
  truncated: boolean;
}

const SUSPICIOUS = picomatch(
  ['**/*secret*', '**/*credential*', '**/*token*', '**/*.pem', '**/*.key', '**/id_*', '**/.env*', '**/*.keystore', '**/*.jks', '**/*.kdbx', '**/.htpasswd'],
  { dot: true, nocase: true },
);
/** Files SecretGuardian writes itself: they hold rules, not secrets. */
const OWN_FILES = /(^|\/)(\.secretguardian\.(yml|yaml|lock\.json)|\.codex\/rules\/secretguardian\.rules|\.gemini\/policies\/secretguardian\.toml)$/;
const NOT_SUSPICIOUS = /\.(md|ts|js|mjs|cjs|tsx|jsx|py|go|rs|java|rb|php|cs|json\.map|pub|example|sample|template)$/i;

/** Which protected files each agent can see, given what is installed in the project and the home folder. */
export function verify(policy: Policy, root: string, home: string, policyPath?: string, limit = 20000): VerifyReport {
  const patterns = protectedPatterns(policy);
  const matcher = new FileMatcher(patterns, policy.files.allow, root, home);
  const agents: Record<string, AgentLayers> = {};
  for (const t of listTargets()) agents[t.id] = t.layers({ policy, patterns, root, home });

  const projectFiles = listFiles(root, 12, limit);
  const candidates = projectFiles.map((f) => ({ shown: f, abs: join(root, f) }));
  for (const p of patterns.filter((x) => x.startsWith('~/'))) {
    const fixed = p.slice(2).replace(/\/?\*\*.*$/, '');
    if (fixed && existsSync(join(home, fixed))) candidates.push({ shown: `~/${fixed}`, abs: join(home, fixed) });
  }

  const files: VerifyReport['files'] = [];
  const uncovered: string[] = [];
  for (const { shown, abs } of candidates) {
    const m = matcher.match(abs, root);
    if (!m) {
      if (SUSPICIOUS(shown) && !NOT_SUSPICIOUS.test(shown) && !OWN_FILES.test(shown)) uncovered.push(shown);
      continue;
    }
    const row: Record<string, Visibility> = {};
    for (const [id, layers] of Object.entries(agents)) {
      row[id] = layers.hook ? 'blocked' : layers.nativePatterns.includes(m.pattern) ? 'partial' : 'visible';
    }
    files.push({ path: shown, pattern: m.pattern, agents: row });
  }
  return { root, policyPath, agents, patternCount: patterns.length, files, uncovered, truncated: projectFiles.length >= limit };
}

const LABEL: Record<Visibility, string> = { blocked: 'blocked', partial: 'partial', visible: 'VISIBLE' };

function pad(s: string, n: number): string {
  return s.length >= n ? `${s} ` : s + ' '.repeat(n - s.length);
}

export function formatReport(r: VerifyReport): string {
  const ids = Object.keys(r.agents);
  const first = Math.max(30, ...r.files.map((f) => f.path.length + 2));
  const lines = [
    `SecretGuardian verify · ${r.root}`,
    `policy / política: ${r.policyPath ?? 'built-in default / la incluida por defecto'}`,
    '',
    pad('Layer / Capa', first) + ids.map((c) => pad(c, 13)).join(''),
    pad('hook', first) + ids.map((a) => pad(r.agents[a]?.hook ? 'yes' : 'no', 13)).join(''),
    pad('native file rules / reglas', first) + ids.map((a) => pad(`${r.agents[a]?.nativePatterns.length ?? 0}/${r.patternCount}`, 13)).join(''),
    '',
  ];
  if (r.files.length === 0) lines.push('No protected files found here. / No hay archivos protegidos aquí.');
  else {
    lines.push(pad('Protected file / Archivo', first) + ids.map((c) => pad(c, 13)).join(''));
    for (const f of r.files) lines.push(pad(f.path, first) + ids.map((a) => pad(LABEL[f.agents[a] ?? 'visible'], 13)).join(''));
  }
  lines.push(
    '',
    'blocked = the SecretGuardian hook stops reads in tools and in the shell / el hook bloquea lecturas en herramientas y consola',
    "partial = only the agent's own rules; shell commands may still read it / solo reglas del agente; la consola aún podría leerlo",
    'VISIBLE = nothing stops this agent / nada lo impide',
  );
  if (r.uncovered.length > 0) {
    lines.push('', 'Look like secrets but no rule covers them / Parecen secretos pero ninguna regla los cubre:');
    for (const u of r.uncovered.slice(0, 30)) lines.push(`  - ${u}`);
  }
  if (r.truncated) lines.push('', '(stopped after the first files; large tree / se detuvo tras los primeros archivos)');
  return lines.join('\n');
}
