# Hook payload fixtures / Fixtures de payloads de hooks

One folder per agent and per format version. Each `*.json` file holds a real-shaped
hook payload (`input`), what `normalizeHookInput` must read from it (`expect`) and the
exact reply the agent needs to block it (`deny`).

Una carpeta por agente y versión de formato. Cuando un agente cambie su formato, agrega
una carpeta nueva en vez de editar la anterior, así seguimos probando ambas versiones.

| Folder | Source checked |
|---|---|
| `claude-code/2.1.x` | Claude Code hooks reference, December 2026 |
| `codex/docs-2026-12` | Codex hooks docs, December 2026 |
| `cursor/hooks-v1` | Cursor `hooks.json` `"version": 1` docs, updated 2026-12-09 |
| `gemini-cli/docs-2026-12` | Gemini CLI hooks reference, December 2026 |

All paths and values are fake. Todos los valores son falsos.
