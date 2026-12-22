import type { HookAdapter } from './types.js';
import { baseEvent, commandText, normalizeToolCall, str, type Obj } from './shared.js';

const EVENTS = new Set(['beforeShellExecution', 'beforeReadFile', 'preToolUse', 'beforeMCPExecution']);

/**
 * Cursor `hooks.json` version 1: `beforeShellExecution`, `beforeReadFile`, `preToolUse`.
 * Docs checked: December 2026 (Cursor's docs now redirect to docs.grok.com; the format is unchanged).
 * Fixtures: test/fixtures/cursor/
 */
export const cursor: HookAdapter = {
  id: 'cursor',
  displayName: 'Cursor',
  detect: (p) => 'cursor_version' in p || EVENTS.has(str(p.hook_event_name) ?? ''),
  normalize(payload) {
    const base = baseEvent('cursor', payload);
    if (base.event === 'beforeShellExecution') return { ...base, kind: 'shell', command: commandText(payload.command) ?? '' };
    if (base.event === 'beforeReadFile') {
      const p = str(payload.file_path);
      return { ...base, kind: 'read', filePaths: p ? [p] : [] };
    }
    return normalizeToolCall(base, payload, {
      shell: new Set(['Shell', 'Bash']),
      read: new Set(['Read', 'Grep', 'Glob']),
      write: new Set(['Write', 'Edit', 'Delete']),
    });
  },
  format(event, decision) {
    const reason = decision.reason ?? 'Blocked by policy';
    // `ask` is only enforced for shell commands, so elsewhere it becomes `deny`.
    const supportsAsk = event.event === 'beforeShellExecution';
    const permission = decision.action === 'ask' && !supportsAsk ? 'deny' : decision.action;
    const out: Obj = { permission };
    if (permission !== 'allow') {
      out.user_message = reason;
      out.agent_message = reason;
    }
    return { stdout: JSON.stringify(out), stderr: '', exitCode: 0 };
  },
};
