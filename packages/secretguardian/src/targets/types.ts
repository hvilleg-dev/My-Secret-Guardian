import type { Policy, Severity } from '../policy/policy.js';

export type Scope = 'project' | 'user';

/** A command prefix to put in an agent's own rule file. */
export interface NativeCommand {
  tokens: string[];
  severity: Severity;
  reason: string;
}

export interface PlannedFile {
  path: string;
  content: string;
  /** Target id, or `secretguardian` for the lock file. */
  agent: string;
  /** What this file does for the agent, one line. */
  what: string;
}

export interface TargetContext {
  policy: Policy;
  /** Every protected file pattern (packs + policy). */
  patterns: string[];
  /** Command prefixes from the enabled rules and the policy's own rules. */
  natives: NativeCommand[];
  /** Project root (where `.secretguardian.yml` lives). */
  root: string;
  home: string;
  scope: Scope;
  /** Folder the files go in: `root` for project scope, `home` for user scope. */
  base: string;
  /** Full hook command for an agent, e.g. `secretguardian hook --agent cursor`. */
  hookCommand(agent: string): string;
  /** Strings this target added to a JSON list last time (from the lock file). */
  previous(path: string, field: string): string[];
  /** Records strings added to a JSON list, so the next compile can replace them. */
  remember(path: string, field: string, values: string[]): void;
}

export interface LayerContext {
  policy: Policy;
  patterns: string[];
  root: string;
  home: string;
}

/** What an agent has installed, for `secretguardian verify`. */
export interface AgentLayers {
  /** The SecretGuardian hook is configured for this agent. */
  hook: boolean;
  /** Protected patterns the agent's own config also covers. */
  nativePatterns: string[];
}

/**
 * One agent's config files. Pairs with a hook adapter in secretguardian-hooks-core
 * that has the same id. See templates/adapter and docs/ARCHITECTURE.md.
 */
export interface Target {
  id: string;
  displayName: string;
  compile(ctx: TargetContext): { files: PlannedFile[]; notes: string[] };
  layers(ctx: LayerContext): AgentLayers;
}
