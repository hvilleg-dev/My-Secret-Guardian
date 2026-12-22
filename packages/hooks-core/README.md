# secretguardian-hooks-core

Hooks core of [SecretGuardian](https://github.com/hvilleg-dev/secret-guardian-guardian-de-secretos) · Núcleo de hooks del Guardián de Secretos.

- `parseCommand(text, 'bash' | 'powershell')`: tree-sitter parser that returns every command a line would run (compound commands, `$(...)`, `bash -c`, `eval`, `pwsh -Command`, heredocs as data, wrappers like `sudo` removed).
- Hook adapters for Claude Code, Codex, Cursor and Gemini CLI: `normalizeHookInput`, `formatHookOutput`, `runHook`, `registerAdapter`.

```ts
import { parseCommand, runHook } from 'secretguardian-hooks-core';

const { commands } = await parseCommand(`cd src && bash -c 'cat ../.env'`);
// [{ name: 'cd', ... }, { name: 'bash', ... }, { name: 'cat', args: ['../.env'], via: ['bash -c'] }]

process.exitCode = await runHook(async (event) =>
  event.kind === 'shell' && event.command?.includes('rm -rf /') ? { action: 'deny', reason: 'nope' } : { action: 'allow' },
);
```

MIT. No native build: grammars are loaded as WebAssembly.
