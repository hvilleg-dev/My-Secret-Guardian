import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectAgent, formatHookOutput, handleHookPayload, normalizeHookInput } from '../src/index.js';

const root = join(import.meta.dirname, 'fixtures');

function fixtures(): { name: string; data: { input: unknown; expect: Record<string, unknown>; deny: { stdout: unknown; exitCode: number } } }[] {
  const out = [];
  for (const agent of readdirSync(root)) {
    const agentDir = join(root, agent);
    if (!statSync(agentDir).isDirectory()) continue;
    for (const version of readdirSync(agentDir)) {
      for (const file of readdirSync(join(agentDir, version))) {
        if (!file.endsWith('.json')) continue;
        out.push({ name: `${agent}/${version}/${file}`, data: JSON.parse(readFileSync(join(agentDir, version, file), 'utf8')) });
      }
    }
  }
  return out;
}

describe('hook payload fixtures', () => {
  for (const { name, data } of fixtures()) {
    it(`reads ${name}`, () => {
      expect(detectAgent(data.input)).toBe(data.expect.agent);
      const event = normalizeHookInput(data.input);
      for (const [k, v] of Object.entries(data.expect)) {
        expect((event as unknown as Record<string, unknown>)[k], k).toEqual(v);
      }
    });
    it(`denies in the agent's format: ${name}`, () => {
      const event = normalizeHookInput(data.input);
      const out = formatHookOutput(event, { action: 'deny', reason: 'blocked' });
      expect(JSON.parse(out.stdout)).toEqual(data.deny.stdout);
      expect(out.exitCode).toBe(data.deny.exitCode);
    });
  }
});

describe('allow and ask', () => {
  const claude = normalizeHookInput({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'ls' } });
  it('allow leaves Claude Code prompts in place (no output)', () => {
    expect(formatHookOutput(claude, { action: 'allow' }).stdout).toBe('');
  });
  it('ask is native in Claude Code', () => {
    const out = JSON.parse(formatHookOutput(claude, { action: 'ask', reason: 'r' }).stdout);
    expect(out.hookSpecificOutput.permissionDecision).toBe('ask');
  });
  it('ask becomes deny with an explanation where the agent lacks it', () => {
    const codex = normalizeHookInput({ hook_event_name: 'PreToolUse', turn_id: 't', tool_name: 'Bash', tool_input: { command: 'ls' } });
    const out = JSON.parse(formatHookOutput(codex, { action: 'ask', reason: 'r' }).stdout);
    expect(out.hookSpecificOutput.permissionDecision).toBe('deny');
    expect(out.hookSpecificOutput.permissionDecisionReason).toMatch(/confirmation/);
    const gemini = normalizeHookInput({ hook_event_name: 'BeforeTool', tool_name: 'run_shell_command', tool_input: { command: 'ls' } });
    expect(formatHookOutput(gemini, { action: 'allow' }).stdout).toBe('{}');
    expect(JSON.parse(formatHookOutput(gemini, { action: 'ask', reason: 'r' }).stdout).decision).toBe('deny');
  });
  it('bad JSON is denied by default', async () => {
    const out = await handleHookPayload('not json', () => ({ action: 'allow' }), { agent: 'claude-code' });
    expect(JSON.parse(out.stdout).hookSpecificOutput.permissionDecision).toBe('deny');
  });
});

describe('adapter registry', () => {
  it('lets a contributor add an agent that is detected before the fallback', async () => {
    const { registerAdapter, listAdapters, getAdapter } = await import('../src/index.js');
    registerAdapter({
      id: 'test-agent',
      displayName: 'Test agent',
      detect: (p) => 'test_agent_version' in p,
      normalize: (p) => ({ agent: 'test-agent', event: 'x', kind: 'shell', command: String(p.cmd), shell: 'bash', filePaths: [], globs: [], cwd: '/', raw: p }),
      format: (_e, d) => ({ stdout: d.action, stderr: '', exitCode: 0 }),
    });
    expect(detectAgent({ test_agent_version: 1 })).toBe('test-agent');
    expect(normalizeHookInput({ test_agent_version: 1, cmd: 'ls' }).command).toBe('ls');
    expect(listAdapters().at(-1)?.id).toBe('claude-code');
    expect(() => getAdapter('nope')).toThrow(/unknown agent/);
  });
});
