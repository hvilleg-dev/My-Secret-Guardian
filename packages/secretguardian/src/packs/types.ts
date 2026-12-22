import type { ParseResult, ShellCommand } from 'secretguardian-hooks-core';

export type Severity = 'deny' | 'ask';

export interface RuleContext {
  /** Folder the command runs in. */
  cwd: string;
  /** The person's home folder. */
  home: string;
  /** Every command found in the command line, with pipelines and functions. */
  result: ParseResult;
}

/** One check. A rule pack is a list of these plus, optionally, protected file patterns. */
export interface CommandRule {
  /** Unique, kebab-case. Shown to people and used in `commands.disable`. */
  id: string;
  /** `deny` blocks; `ask` asks a person where the agent supports it, and blocks elsewhere. */
  severity: Severity;
  /** One line in English and one in Spanish, used in messages and `secretguardian rules`. */
  en: string;
  es: string;
  /** Checks one command (after `sudo`, `env`, `bash -c`... were peeled off). */
  match?: (cmd: ShellCommand, ctx: RuleContext) => boolean;
  /** Checks the whole command line at once (pipelines, functions). */
  matchScript?: (ctx: RuleContext) => boolean;
  /**
   * Token prefixes for the agents' own rule files (Claude Code `Bash(...)`, Codex
   * `prefix_rule`, Gemini CLI policies). They are a coarse first layer; the hook does the real work.
   */
  native?: string[][];
}

export interface RulePack {
  /** Unique id used in the policy's `packs:` list. */
  id: string;
  en: string;
  es: string;
  /** gitignore-style patterns this pack protects from reads (see docs/policy.md). */
  files?: string[];
  rules: CommandRule[];
}

/** A rule with the pack it came from and the severity the policy chose. */
export interface ActiveRule extends CommandRule {
  pack: string;
}
