import { cloudPack } from './cloud.js';
import { destructivePack } from './destructive.js';
import { dockerPack } from './docker.js';
import { gitPack } from './git.js';
import { secretsPack } from './secrets.js';
import { sqlPack } from './sql.js';
import type { ActiveRule, RulePack, Severity } from './types.js';

const registry: RulePack[] = [secretsPack, destructivePack, gitPack, dockerPack, sqlPack, cloudPack];

/** Adds a rule pack, or replaces one with the same id. Rule ids must stay unique across packs. */
export function registerPack(pack: RulePack): void {
  const taken = new Set(registry.filter((p) => p.id !== pack.id).flatMap((p) => p.rules.map((r) => r.id)));
  const clash = pack.rules.find((r) => taken.has(r.id));
  if (clash) throw new Error(`rule id "${clash.id}" already exists in another pack`);
  const i = registry.findIndex((p) => p.id === pack.id);
  if (i >= 0) registry[i] = pack;
  else registry.push(pack);
}

export function listPacks(): readonly RulePack[] {
  return registry;
}

export function getPack(id: string): RulePack | undefined {
  return registry.find((p) => p.id === id);
}

/** Rules of the enabled packs, minus disabled ids, with severity overrides applied. */
export function activeRules(packs: string[], disable: string[], severity: Record<string, Severity>): ActiveRule[] {
  return registry
    .filter((p) => packs.includes(p.id))
    .flatMap((p) => p.rules.map((r) => ({ ...r, pack: p.id })))
    .filter((r) => !disable.includes(r.id))
    .map((r) => ({ ...r, severity: severity[r.id] ?? r.severity }));
}

/** Protected file patterns contributed by the enabled packs. */
export function packFiles(packs: string[]): string[] {
  return registry.filter((p) => packs.includes(p.id)).flatMap((p) => p.files ?? []);
}

export const BUILTIN_PACKS = registry.map((p) => p.id);

export type { ActiveRule, CommandRule, RuleContext, RulePack, Severity } from './types.js';
export * as packHelpers from './helpers.js';
