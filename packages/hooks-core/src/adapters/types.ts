import type { Decision, HookEvent, HookOutput } from '../events.js';

/**
 * One agent's hook protocol. To support a new agent, write one of these
 * (see templates/adapter and docs/ARCHITECTURE.md) and register it.
 */
export interface HookAdapter {
  /** Stable id used on the command line: `secretguardian hook --agent <id>`. */
  id: string;
  /** Human name, e.g. "Claude Code". */
  displayName: string;
  /** True when a payload clearly comes from this agent. Used only when `--agent` is not given. */
  detect(payload: Record<string, unknown>): boolean;
  /** Reads the agent's JSON payload into a {@link HookEvent}. */
  normalize(payload: Record<string, unknown>): HookEvent;
  /** Writes a decision the way the agent expects it. `allow` must never skip the agent's own prompts. */
  format(event: HookEvent, decision: Decision): HookOutput;
}
