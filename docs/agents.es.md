# Agentes

[English](agents.md) · **Español**

Lo que el Guardián de Secretos escribe para cada agente, la documentación contra la que se revisó y los límites conocidos. Los formatos cambian seguido: si algo aquí está desactualizado, abre un issue con el enlace a la documentación nueva.

## Claude Code

- Documentación revisada: referencia de hooks, permisos y plugins, diciembre de 2026 (v2.1.x).
- Escribe `.claude/settings.json`: `permissions.deny` con `Read(<patrón>)` para cada archivo protegido y `Bash(<prefijo>)` / `Bash(<prefijo> *)` para los prefijos de comandos nativos; `permissions.ask` para las reglas que preguntan; y un hook `PreToolUse` para `Bash|PowerShell|Read|Edit|Write|MultiEdit|NotebookEdit|Grep|Glob`.
- Los deny `Read(...)` también bloquean Edit y Write sobre la misma ruta.
- Límites de la capa nativa (según la documentación de Claude Code): no ve `/bin/rm`, `bash -c '...'` ni archivos leídos por scripts. El hook cubre eso.
- Plugin: `plugin/` en este repo, se instala con `/plugin marketplace add hvilleg-dev/secret-guardian-guardian-de-secretos`.
- Cuando el hook permite, no imprime nada, así que los avisos propios de Claude Code se mantienen.

## OpenAI Codex CLI

- Documentación revisada: reglas, hooks y permisos, diciembre de 2026.
- Escribe `.codex/rules/secretguardian.rules` con `prefix_rule(pattern=[...], decision="forbidden" | "prompt")` y `.codex/hooks.json` con un hook `PreToolUse` para `Bash|apply_patch`.
- Codex carga los archivos `.codex/` del proyecto solo en proyectos de confianza, y pide confiar en los hooks nuevos con `/hooks`.
- Los hooks de Codex no soportan `ask`: el Guardián bloquea y dice que una persona debe confirmar.
- Codex no tiene un deny de archivos por proyecto. `secretguardian print codex-profile` imprime un perfil de permisos (beta) para pegar en `~/.codex/config.toml`.

## Cursor

- Documentación revisada: `hooks.json` versión 1 y archivos ignore, diciembre de 2026 (la documentación de Cursor ahora redirige a docs.grok.com; los archivos `.cursor/` no cambiaron).
- Escribe un bloque administrado en `.cursorignore` y `.cursor/hooks.json` con `beforeShellExecution` y `beforeReadFile`.
- `.cursorignore` cubre al agente, Tab y las menciones con @, no la terminal. El hook cubre la terminal.
- `ask` funciona para comandos de consola; para lecturas de archivos se convierte en `deny`.

## Gemini CLI

- Documentación revisada: referencia de hooks, motor de políticas y `.geminiignore`, diciembre de 2026.
- Escribe un bloque administrado en `.geminiignore` y un hook `BeforeTool` en `.gemini/settings.json`.
- Según la documentación, los archivos de política del proyecto todavía no se leen, así que las reglas del motor de políticas (`run_shell_command` y `read_file`) solo se escriben con `--scope user`, en `~/.gemini/policies/secretguardian.toml`.
- Gemini CLI permite la acción cuando un hook imprime JSON inválido, por eso el hook siempre imprime JSON (`{}` para permitir).
- `ask` se convierte en `deny` con una nota.

## Todavía no soportados

Windsurf, Cline, Roo Code, Aider, el agente de GitHub Copilot, Amp y la interfaz de terminal de Grok Build. Cada uno es un buen primer adaptador: mira [good-first-issues.es.md](good-first-issues.es.md).
