import type { HookAdapter } from './types.js';
import { baseEvent, normalizeToolCall, permissionDecisionOutput } from './shared.js';

/**
 * Claude Code `PreToolUse` hooks.
 * Docs checked: code.claude.com/docs/en/hooks, December 2026 (v2.1.x).
 * Fixtures: test/fixtures/claude-code/
 */
export const claudeCode: HookAdapter = {
  id: 'claude-code',
  displayName: 'Claude Code',
  // Claude Code is the fallback: other adapters are checked first.
  detect: () => true,
  normalize(payload) {
    return normalizeToolCall(baseEvent('claude-code', payload), payload, {
      shell: new Set(['Bash']),
      powershell: new Set(['PowerShell']),
      read: new Set(['Read', 'Grep', 'Glob', 'NotebookRead', 'LS']),
      write: new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']),
    });
  },
  format: (event, decision) => permissionDecisionOutput(event, decision, true),
};
