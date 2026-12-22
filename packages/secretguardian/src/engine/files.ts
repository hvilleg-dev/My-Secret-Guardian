import { readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import picomatch from 'picomatch';

/**
 * gitignore-style matching for protected files:
 * - `.env` (no slash): matches that name in any folder, inside or outside the project.
 * - `config/secrets.yml` or `/secrets/**`: relative to the project root.
 * - `~/.ssh/**`: relative to the home folder.
 * - `secrets/` (trailing slash): everything inside that folder.
 */
interface Compiled {
  pattern: string;
  kind: 'name' | 'project' | 'home';
  test: (p: string) => boolean;
}

function compile(pattern: string): Compiled {
  let p = pattern.trim();
  if (p.endsWith('/')) p = `${p}**`;
  const opts = { dot: true, nocase: process.platform === 'win32' };
  if (p.startsWith('~/')) {
    return { pattern, kind: 'home', test: picomatch(p.slice(2), opts) };
  }
  const anchored = p.startsWith('/');
  if (anchored) p = p.slice(1);
  if (!anchored && !p.includes('/')) {
    return { pattern, kind: 'name', test: picomatch(p, opts) };
  }
  return { pattern, kind: 'project', test: picomatch(p, opts) };
}

function toPosix(p: string): string {
  return p.split(sep).join('/');
}

function inside(rel: string): boolean {
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

export interface FileMatch {
  /** The deny pattern that matched. */
  pattern: string;
}

export class FileMatcher {
  private readonly deny: Compiled[];
  private readonly allow: Compiled[];

  constructor(
    denyPatterns: string[],
    allowPatterns: string[],
    readonly projectRoot: string,
    readonly home: string = homedir(),
  ) {
    this.deny = denyPatterns.map(compile);
    this.allow = allowPatterns.map(compile);
  }

  /** Expands `~` and resolves the path against `cwd`. */
  resolvePath(path: string, cwd: string): string {
    let p = path;
    if (p === '~') p = this.home;
    else if (p.startsWith('~/') || p.startsWith('~\\')) p = join(this.home, p.slice(2));
    else if (/^\$HOME([/\\]|$)/.test(p)) p = join(this.home, p.slice(5));
    else if (/^\$\{HOME\}([/\\]|$)/.test(p)) p = join(this.home, p.slice(7));
    else if (/^\$env:(USERPROFILE|HOME)([/\\]|$)/i.test(p)) p = join(this.home, p.replace(/^\$env:\w+/i, ''));
    return resolve(cwd, p);
  }

  private hit(list: Compiled[], abs: string): Compiled | undefined {
    const name = abs.split(/[\\/]/).pop() ?? abs;
    const relProject = relative(this.projectRoot, abs);
    const relHome = relative(this.home, abs);
    for (const c of list) {
      if (c.kind === 'name') {
        if (c.test(name)) return c;
        // `secrets` also protects `secrets/x` when written without a slash
        if (inside(relProject) && toPosix(relProject).split('/').some((part) => c.test(part))) return c;
      } else if (c.kind === 'project') {
        if (inside(relProject) && c.test(toPosix(relProject))) return c;
      } else if (inside(relHome) && c.test(toPosix(relHome))) {
        return c;
      }
    }
    return undefined;
  }

  /** Returns the matching deny pattern, or undefined when the path is not protected. */
  match(path: string, cwd: string): FileMatch | undefined {
    if (!path) return undefined;
    const abs = this.resolvePath(path, cwd);
    const denied = this.hit(this.deny, abs);
    if (!denied) return undefined;
    if (this.hit(this.allow, abs)) return undefined;
    return { pattern: denied.pattern };
  }

  /**
   * True when a glob typed by the agent (`*.env`, `**\/.env*`) could pick up a protected
   * file in `cwd`. Checks real files on disk, up to `limit` entries.
   */
  globHits(glob: string, cwd: string, limit = 5000): FileMatch | undefined {
    const files = listFiles(cwd, glob.includes('**') || glob.includes('/') ? 8 : 1, limit);
    const isMatch = picomatch(glob.replace(/^\.\//, ''), { dot: true });
    for (const rel of files) {
      if (!isMatch(rel) && !isMatch(rel.split('/').pop() ?? rel)) continue;
      const m = this.match(rel, cwd);
      if (m) return m;
    }
    return undefined;
  }

  /** First protected file found under `dir`, for recursive searches. */
  firstProtectedUnder(dir: string, cwd: string, limit = 5000): { file: string; match: FileMatch } | undefined {
    const abs = this.resolvePath(dir, cwd);
    for (const rel of listFiles(abs, 8, limit)) {
      const m = this.match(join(abs, rel), cwd);
      if (m) return { file: rel, match: m };
    }
    return undefined;
  }
}

const SKIP_DIRS = new Set(['node_modules', '.git', '.hg', '.svn', 'dist', 'build', '.venv', 'venv', '__pycache__', '.next', 'target']);

/** Lists files under `dir` (relative, posix), skipping heavy folders. */
export function listFiles(dir: string, maxDepth: number, limit: number): string[] {
  const out: string[] = [];
  const walk = (current: string, rel: string, depth: number) => {
    if (out.length >= limit || depth > maxDepth) return;
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (out.length >= limit) return;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) walk(join(current, e.name), r, depth + 1);
      } else {
        out.push(r);
      }
    }
  };
  walk(dir, '', 1);
  return out;
}
