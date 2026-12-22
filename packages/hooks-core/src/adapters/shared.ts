import type { Decision, HookEvent, HookOutput } from '../events.js';

export type Obj = Record<string, unknown>;

export function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}

/** Reads the `snake_case` or `camelCase` spelling of a field. */
export function field(o: Obj, snake: string): unknown {
  if (snake in o) return o[snake];
  const camel = snake.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  return o[camel];
}

function quoteArg(a: string): string {
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`;
}

/** Some agents send `command` as an argv array; turn it into one command line. */
export function commandText(v: unknown): string | undefined {
  if (typeof v === 'string') return v;
  if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return (v as string[]).map(quoteArg).join(' ');
  return undefined;
}

export function baseEvent(agent: string, raw: Obj): HookEvent {
  const event = str(field(raw, 'hook_event_name')) ?? '';
  const roots = field(raw, 'workspace_roots');
  const cwd = str(field(raw, 'cwd')) ?? (Array.isArray(roots) ? str(roots[0]) : undefined) ?? process.cwd();
  return { agent, event, kind: 'other', shell: 'bash', filePaths: [], globs: [], cwd, raw };
}

export function pathsFrom(input: Obj): { files: string[]; globs: string[] } {
  const files: string[] = [];
  const globs: string[] = [];
  for (const key of ['file_path', 'absolute_path', 'path', 'notebook_path', 'dir_path', 'directory']) {
    const v = field(input, key);
    if (typeof v === 'string' && v) files.push(v);
  }
  for (const key of ['paths', 'file_paths']) {
    const v = field(input, key);
    if (Array.isArray(v)) for (const p of v) if (typeof p === 'string') files.push(p);
  }
  for (const key of ['pattern', 'glob', 'include']) {
    const v = field(input, key);
    if (typeof v === 'string' && /[*?[{]|\//.test(v)) globs.push(v);
    if (Array.isArray(v)) for (const p of v) if (typeof p === 'string') globs.push(p);
  }
  return { files, globs };
}

/** Files named in an `apply_patch` body (`*** Update File: path`). */
export function patchFiles(patch: string): string[] {
  const out: string[] = [];
  const re = /^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$/gm;
  for (let m = re.exec(patch); m; m = re.exec(patch)) {
    const p = (m[1] ?? m[2] ?? '').trim();
    if (p) out.push(p);
  }
  return out;
}

export interface ToolNames {
  shell: Set<string>;
  powershell?: Set<string>;
  read: Set<string>;
  write: Set<string>;
}

/** Turns a `{tool_name, tool_input}` payload into an event, given the agent's tool names. */
export function normalizeToolCall(base: HookEvent, raw: Obj, tools: ToolNames): HookEvent {
  const toolName = str(field(raw, 'tool_name'));
  const inputRaw = field(raw, 'tool_input');
  const input: Obj = isObj(inputRaw) ? inputRaw : {};
  if (!toolName) return base;
  if (toolName === 'apply_patch') {
    const text = commandText(input.command) ?? str(input.patch) ?? str(input.input) ?? '';
    return { ...base, toolName, kind: 'write', filePaths: patchFiles(text) };
  }
  const isPs = tools.powershell?.has(toolName) ?? false;
  if (tools.shell.has(toolName) || isPs) {
    const command = commandText(input.command) ?? commandText(input.cmd) ?? '';
    return { ...base, toolName, kind: 'shell', command, shell: isPs ? 'powershell' : 'bash' };
  }
  const { files, globs } = pathsFrom(input);
  if (tools.read.has(toolName)) return { ...base, toolName, kind: 'read', filePaths: files, globs };
  if (tools.write.has(toolName)) return { ...base, toolName, kind: 'write', filePaths: files, globs };
  return { ...base, toolName, filePaths: files, globs };
}

/**
 * Claude Code style reply, also used by Codex:
 * `{"hookSpecificOutput":{"permissionDecision":"deny", ...}}`. `allow` prints nothing.
 */
export function permissionDecisionOutput(event: HookEvent, decision: Decision, supportsAsk: boolean): HookOutput {
  if (decision.action === 'allow') return { stdout: '', stderr: '', exitCode: 0 };
  const downgraded = decision.action === 'ask' && !supportsAsk;
  const reason = downgraded
    ? `Needs a person's confirmation: ${decision.reason ?? ''}`.trim()
    : decision.reason ?? 'Blocked by policy';
  const out = {
    hookSpecificOutput: {
      hookEventName: event.event || 'PreToolUse',
      permissionDecision: downgraded ? 'deny' : decision.action,
      permissionDecisionReason: reason,
    },
  };
  return { stdout: JSON.stringify(out), stderr: '', exitCode: 0 };
}
