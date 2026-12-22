import type { ShellLanguage } from './shell/types.js';

/** Agent id, e.g. `claude-code`. Built-in ids are listed in `BUILTIN_AGENTS`; adapters can add more. */
export type AgentId = string;

/** What the agent is about to do, in one shape for every agent. */
export interface HookEvent {
  agent: AgentId;
  /** Event name as the agent sent it (`PreToolUse`, `beforeShellExecution`, `BeforeTool`...). */
  event: string;
  /** `shell`: run a command. `read`: read or search files. `write`: change files. `other`: anything else. */
  kind: 'shell' | 'read' | 'write' | 'other';
  toolName?: string;
  /** Command line, for `shell` events. */
  command?: string;
  /** Dialect of `command`. */
  shell: ShellLanguage;
  /** Paths the tool will touch, as the agent sent them. */
  filePaths: string[];
  /** Glob patterns the tool will expand (e.g. a Glob or Grep tool). */
  globs: string[];
  /** Working directory reported by the agent, or the process cwd. */
  cwd: string;
  raw: Record<string, unknown>;
}

export type DecisionAction = 'allow' | 'deny' | 'ask';

export interface Decision {
  action: DecisionAction;
  /** Shown to the agent (and usually to the person). */
  reason?: string;
}

/** What the hook process must print and return. */
export interface HookOutput {
  stdout: string;
  stderr: string;
  exitCode: number;
}
