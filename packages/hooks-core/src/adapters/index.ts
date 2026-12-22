import type { Decision, HookEvent, HookOutput } from '../events.js';
import { claudeCode } from './claude-code.js';
import { codex } from './codex.js';
import { cursor } from './cursor.js';
import { geminiCli } from './gemini-cli.js';
import { isObj } from './shared.js';
import type { HookAdapter } from './types.js';

/** Registered adapters, in detection order (most specific first, Claude Code last). */
const registry: HookAdapter[] = [cursor, geminiCli, codex, claudeCode];

export const BUILTIN_AGENTS = ['claude-code', 'codex', 'cursor', 'gemini-cli'] as const;

/** Adds an adapter (or replaces one with the same id). New adapters are detected before the fallback. */
export function registerAdapter(adapter: HookAdapter): void {
  const i = registry.findIndex((a) => a.id === adapter.id);
  if (i >= 0) registry[i] = adapter;
  else registry.splice(registry.length - 1, 0, adapter);
}

export function listAdapters(): readonly HookAdapter[] {
  return registry;
}

export function getAdapter(id: string): HookAdapter {
  const a = registry.find((x) => x.id === id);
  if (!a) throw new Error(`unknown agent "${id}". Known: ${registry.map((x) => x.id).join(', ')}`);
  return a;
}

/** Guesses which agent sent a payload. Prefer `--agent`; this is the fallback. */
export function detectAgent(payload: unknown): string {
  const p = isObj(payload) ? payload : {};
  return (registry.find((a) => a.detect(p)) ?? claudeCode).id;
}

export function normalizeHookInput(payload: unknown, agent: string = detectAgent(payload)): HookEvent {
  return getAdapter(agent).normalize(isObj(payload) ? payload : {});
}

export function formatHookOutput(event: HookEvent, decision: Decision): HookOutput {
  return getAdapter(event.agent).format(event, decision);
}

export type { HookAdapter } from './types.js';
export * as adapterHelpers from './shared.js';
