import { claudeCodeTarget } from './claude-code.js';
import { codexTarget } from './codex.js';
import { cursorTarget } from './cursor.js';
import { geminiCliTarget } from './gemini-cli.js';
import type { Target } from './types.js';

const registry: Target[] = [claudeCodeTarget, codexTarget, cursorTarget, geminiCliTarget];

/** Adds a target, or replaces one with the same id. Pair it with a hook adapter of the same id. */
export function registerTarget(target: Target): void {
  const i = registry.findIndex((t) => t.id === target.id);
  if (i >= 0) registry[i] = target;
  else registry.push(target);
}

export function listTargets(): readonly Target[] {
  return registry;
}

export function getTarget(id: string): Target {
  const t = registry.find((x) => x.id === id);
  if (!t) throw new Error(`unknown target "${id}". Known: ${registry.map((x) => x.id).join(', ')}`);
  return t;
}

export type { AgentLayers, LayerContext, NativeCommand, PlannedFile, Scope, Target, TargetContext } from './types.js';
export { claudeReadRule } from './claude-code.js';
export { codexProfileSnippet, codexRulesFile } from './codex.js';
export { geminiPolicyFile } from './gemini-cli.js';
export * as targetHelpers from './shared.js';
