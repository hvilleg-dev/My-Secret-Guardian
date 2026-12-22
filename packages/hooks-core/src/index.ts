export { parseCommand } from './shell/parse.js';
export { setWasmDir, findWasmDir } from './shell/loader.js';
export { unwrapCommand, nestedScript, runsStdinAsScript, basename } from './shell/unwrap.js';
export { canonicalPowerShellName } from './shell/powershell-fallback.js';
export type { ParseOptions, ParseResult, Redirect, ShellCommand, ShellLanguage } from './shell/types.js';
export type { AgentId, Decision, DecisionAction, HookEvent, HookOutput } from './events.js';
export {
  BUILTIN_AGENTS,
  registerAdapter,
  listAdapters,
  getAdapter,
  detectAgent,
  normalizeHookInput,
  formatHookOutput,
  adapterHelpers,
} from './adapters/index.js';
export type { HookAdapter } from './adapters/index.js';
export { runHook, handleHookPayload, readStdin } from './hook.js';
export type { RunHookOptions } from './hook.js';
