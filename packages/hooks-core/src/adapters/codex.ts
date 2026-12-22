import type { HookAdapter } from './types.js';
import { baseEvent, normalizeToolCall, permissionDecisionOutput } from './shared.js';

/**
 * OpenAI Codex CLI `PreToolUse` hooks (same shape as Claude Code, no `ask`).
 * Docs checked: Codex hooks docs, December 2026.
 * Fixtures: test/fixtures/codex/
 */
export const codex: HookAdapter = {
  id: 'codex',
  displayName: 'OpenAI Codex CLI',
  detect: (p) => 'turn_id' in p || 'turnId' in p,
  normalize(payload) {
    return normalizeToolCall(baseEvent('codex', payload), payload, {
      shell: new Set(['Bash', 'shell', 'exec_command', 'local_shell', 'unified_exec']),
      read: new Set(),
      write: new Set(['apply_patch']),
    });
  },
  // Codex rejects `ask`, so it becomes `deny` with a note that a person must confirm.
  format: (event, decision) => permissionDecisionOutput(event, decision, false),
};
