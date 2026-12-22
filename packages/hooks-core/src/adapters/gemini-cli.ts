import type { HookAdapter } from './types.js';
import { baseEvent, normalizeToolCall } from './shared.js';

/**
 * Gemini CLI `BeforeTool` hooks.
 * Docs checked: geminicli.com/docs/hooks/reference, December 2026.
 * Fixtures: test/fixtures/gemini-cli/
 */
export const geminiCli: HookAdapter = {
  id: 'gemini-cli',
  displayName: 'Gemini CLI',
  detect: (p) => p.hook_event_name === 'BeforeTool' || p.hook_event_name === 'AfterTool' || 'mcp_context' in p,
  normalize(payload) {
    return normalizeToolCall(baseEvent('gemini-cli', payload), payload, {
      shell: new Set(['run_shell_command']),
      read: new Set(['read_file', 'read_many_files', 'glob', 'search_file_content', 'grep', 'list_directory']),
      write: new Set(['write_file', 'replace', 'edit']),
    });
  },
  format(event, decision) {
    // stdout must be pure JSON. `{}` keeps Gemini's own confirmation flow; `ask` is not a documented value.
    if (decision.action === 'allow') return { stdout: '{}', stderr: '', exitCode: 0 };
    const reason = decision.reason ?? 'Blocked by policy';
    const text = decision.action === 'ask' ? `Needs a person's confirmation: ${reason}` : reason;
    return { stdout: JSON.stringify({ decision: 'deny', reason: text }), stderr: '', exitCode: 0 };
  },
};
