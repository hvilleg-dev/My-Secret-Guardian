import { detectAgent, formatHookOutput, normalizeHookInput } from './adapters/index.js';
import type { AgentId, Decision, HookEvent, HookOutput } from './events.js';

export interface RunHookOptions {
  /** Agent that runs the hook. Guessed from the payload when left out. */
  agent?: AgentId;
  /** What to do when the handler throws or the payload is not JSON. Default `deny`. */
  onError?: 'allow' | 'deny';
}

/** Reads all of stdin as text. */
export async function readStdin(stream: NodeJS.ReadableStream = process.stdin): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer));
  return Buffer.concat(chunks).toString('utf8');
}

/** Pure version of {@link runHook}: payload text in, agent-specific output out. */
export async function handleHookPayload(
  payload: string,
  handler: (event: HookEvent) => Decision | Promise<Decision>,
  options: RunHookOptions = {},
): Promise<HookOutput> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    const agent = options.agent ?? 'claude-code';
    const event = normalizeHookInput({}, agent);
    return formatHookOutput(event, {
      action: options.onError ?? 'deny',
      reason: 'Hook payload was not valid JSON',
    });
  }
  const agent = options.agent ?? detectAgent(parsed);
  const event = normalizeHookInput(parsed, agent);
  try {
    return formatHookOutput(event, await handler(event));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return formatHookOutput(event, { action: options.onError ?? 'deny', reason: `Hook error: ${message}` });
  }
}

/** Reads the payload from stdin, runs the handler and writes the reply in the agent's format. */
export async function runHook(
  handler: (event: HookEvent) => Decision | Promise<Decision>,
  options: RunHookOptions = {},
): Promise<number> {
  const out = await handleHookPayload(await readStdin(), handler, options);
  if (out.stdout) process.stdout.write(out.stdout + '\n');
  if (out.stderr) process.stderr.write(out.stderr + '\n');
  return out.exitCode;
}
