/**
 * Peels off command wrappers (`sudo`, `env`, `timeout`, `nohup`...) so rules see the
 * real command. Option handling is deliberately approximate: when in doubt we keep
 * going, because a missed wrapper means a missed rule.
 */

/** Wrapper name -> options that take a separate value. */
const WRAPPERS: Record<string, Set<string>> = {
  sudo: new Set(['-u', '-g', '-h', '-p', '-C', '-D', '-r', '-t', '-U', '--user', '--group', '--host', '--prompt']),
  doas: new Set(['-u', '-C']),
  env: new Set(['-u', '--unset', '-C', '--chdir', '-S', '--split-string']),
  nohup: new Set(),
  nice: new Set(['-n', '--adjustment']),
  ionice: new Set(['-c', '-n', '-p', '--class', '--classdata']),
  time: new Set(['-f', '-o', '--format', '--output']),
  timeout: new Set(['-s', '-k', '--signal', '--kill-after']),
  stdbuf: new Set(['-i', '-o', '-e']),
  command: new Set(),
  builtin: new Set(),
  exec: new Set(['-a']),
  noglob: new Set(),
  caffeinate: new Set(['-t', '-w']),
  unbuffer: new Set(),
  chronic: new Set(),
  xargs: new Set(['-a', '-d', '-E', '-e', '-I', '-i', '-L', '-l', '-n', '-P', '-s', '--arg-file', '--delimiter', '--max-args', '--max-procs', '--replace']),
  flock: new Set(['-w', '-E', '--timeout', '--conflict-exit-code']),
};

/** Wrappers whose first positional argument is not the command (duration, lock file...). */
const SKIP_FIRST_POSITIONAL = new Set(['timeout', 'flock']);

export function basename(word: string): string {
  const parts = word.split(/[\\/]/);
  return parts[parts.length - 1] ?? word;
}

export interface Unwrapped {
  argv: string[];
  via: string[];
}

export function unwrapCommand(argv: string[]): Unwrapped {
  let rest = [...argv];
  const via: string[] = [];
  for (let guard = 0; guard < 10 && rest.length > 0; guard++) {
    const name = basename(rest[0] ?? '');
    const withValue = WRAPPERS[name];
    if (!withValue) break;
    let i = 1;
    let skippedPositional = false;
    while (i < rest.length) {
      const a = rest[i] ?? '';
      if (a === '--') {
        i++;
        break;
      }
      if (name === 'env' && /^[A-Za-z_][A-Za-z0-9_]*=/.test(a)) {
        i++;
        continue;
      }
      if (a.startsWith('-') && a.length > 1) {
        if (withValue.has(a)) i += 2;
        else i += 1;
        continue;
      }
      if (SKIP_FIRST_POSITIONAL.has(name) && !skippedPositional) {
        skippedPositional = true;
        i++;
        continue;
      }
      break;
    }
    // `env` or `time` alone is a command of its own, not a wrapper
    if (i >= rest.length) break;
    via.push(name);
    rest = rest.slice(i);
  }
  return { argv: rest, via };
}

const POSIX_SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'mksh', 'ash', 'busybox']);
const PWSH = new Set(['pwsh', 'pwsh.exe', 'powershell', 'powershell.exe']);

export interface NestedScript {
  language: 'bash' | 'powershell';
  script: string;
  via: string;
}

/** Detects `bash -c '...'`, `sh -lc "..."`, `pwsh -Command ...`, `powershell -EncodedCommand ...`. */
export function nestedScript(name: string, args: string[]): NestedScript | undefined {
  const lower = name.toLowerCase();
  if (POSIX_SHELLS.has(lower)) {
    let i = 0;
    if (lower === 'busybox') {
      const inner = args[0] ? basename(args[0]) : '';
      if (!POSIX_SHELLS.has(inner)) return undefined;
      i = 1;
    }
    for (; i < args.length; i++) {
      const a = args[i] ?? '';
      if (a === '--') break;
      if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(a)) {
        const script = args[i + 1];
        if (script !== undefined) return { language: 'bash', script, via: `${lower} -c` };
        return undefined;
      }
      if (!a.startsWith('-') && !a.startsWith('+')) break;
    }
    return undefined;
  }
  if (PWSH.has(lower)) {
    for (let i = 0; i < args.length; i++) {
      const a = (args[i] ?? '').toLowerCase();
      if (a === '-encodedcommand' || a === '-enc' || a === '-e' || a === '-ec') {
        const encoded = args[i + 1];
        if (!encoded) return undefined;
        try {
          const script = Buffer.from(encoded, 'base64').toString('utf16le');
          return { language: 'powershell', script, via: `${lower} -EncodedCommand` };
        } catch {
          return undefined;
        }
      }
      if (a === '-command' || a === '-c' || a === '-com') {
        const script = args.slice(i + 1).join(' ');
        if (script) return { language: 'powershell', script, via: `${lower} -Command` };
        return undefined;
      }
      if (!a.startsWith('-')) {
        // `pwsh "Remove-Item ..."` runs the text as a command too
        return { language: 'powershell', script: args.slice(i).join(' '), via: lower };
      }
    }
  }
  if (lower === 'cmd' || lower === 'cmd.exe') {
    const idx = args.findIndex((a) => /^\/[ck]$/i.test(a));
    if (idx >= 0 && args.length > idx + 1) {
      return { language: 'bash', script: args.slice(idx + 1).join(' '), via: 'cmd /c' };
    }
  }
  return undefined;
}

/** True when this command runs whatever arrives on stdin as a script (`bash`, `sh -s`, `pwsh -`). */
export function runsStdinAsScript(name: string, args: string[]): 'bash' | 'powershell' | undefined {
  const lower = name.toLowerCase();
  if (POSIX_SHELLS.has(lower) && lower !== 'busybox') {
    const positional = args.filter((a) => !a.startsWith('-'));
    if (positional.length === 0) return 'bash';
    return undefined;
  }
  if (PWSH.has(lower)) {
    if (args.length === 0 || args.includes('-') || args.some((a) => /^-command$/i.test(a) && args[args.indexOf(a) + 1] === '-')) {
      return 'powershell';
    }
  }
  return undefined;
}
