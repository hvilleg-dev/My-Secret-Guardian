# Agents · Agentes

What SecretGuardian writes for each agent, the docs it was checked against, and known limits. Formats change often: if something here is out of date, please open an issue with a link to the new docs.

Lo que el Guardián de Secretos escribe para cada agente, la documentación revisada y los límites conocidos.

## Claude Code

- Docs checked: hooks, permissions and plugins reference, December 2026 (v2.1.x).
- Writes `.claude/settings.json`: `permissions.deny` with `Read(<pattern>)` for every protected file and `Bash(<prefix>)` / `Bash(<prefix> *)` for native command prefixes; `permissions.ask` for ask rules; a `PreToolUse` hook for `Bash|PowerShell|Read|Edit|Write|MultiEdit|NotebookEdit|Grep|Glob`.
- `Read(...)` denies also block Edit and Write on the same path.
- Limits of the native layer (from Claude Code's docs): it does not see `/bin/rm`, `bash -c '...'` or files read by scripts. The hook covers these.
- Plugin: `plugin/` in this repo, installed with `/plugin marketplace add hvilleg-dev/secret-guardian-guardian-de-secretos`.
- `allow` from the hook prints nothing, so Claude Code's own prompts stay.

## OpenAI Codex CLI

- Docs checked: rules, hooks and permissions docs, December 2026.
- Writes `.codex/rules/secretguardian.rules` with `prefix_rule(pattern=[...], decision="forbidden" | "prompt")` and `.codex/hooks.json` with a `PreToolUse` hook for `Bash|apply_patch`.
- Codex loads project `.codex/` files only for trusted projects, and asks you to trust new hooks with `/hooks`.
- Codex hooks do not support `ask`: SecretGuardian denies and says a person must confirm.
- Codex has no project-level file deny. `secretguardian print codex-profile` prints a permission profile (beta) to paste into `~/.codex/config.toml`.

## Cursor

- Docs checked: `hooks.json` version 1 and ignore-file docs, December 2026 (Cursor's docs now redirect to docs.grok.com; the `.cursor/` files are unchanged).
- Writes a managed block in `.cursorignore` and `.cursor/hooks.json` with `beforeShellExecution` and `beforeReadFile`.
- `.cursorignore` covers the agent, Tab and @-mentions, not the terminal. The hook covers the terminal.
- `ask` works for shell commands; for file reads it becomes `deny`.

## Gemini CLI

- Docs checked: hooks reference, policy engine and `.geminiignore` docs, December 2026.
- Writes a managed block in `.geminiignore` and a `BeforeTool` hook in `.gemini/settings.json`.
- Project policy files are documented as not read yet, so policy-engine rules (`run_shell_command` and `read_file`) are written only with `--scope user`, to `~/.gemini/policies/secretguardian.toml`.
- Gemini CLI allows the action when a hook prints invalid JSON, so the hook always prints JSON (`{}` for allow).
- `ask` becomes `deny` with a note.

## Not supported yet · Todavía no

Windsurf, Cline, Roo Code, Aider, GitHub Copilot agent, Amp, Grok Build's terminal UI. Each is a good first adapter: see [good-first-issues.md](good-first-issues.md).
