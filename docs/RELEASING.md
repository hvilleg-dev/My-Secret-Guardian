# Releasing and repo setup

**English** · [Español](RELEASING.es.md)

Steps that need the maintainer's own GitHub or npm account.

## GitHub settings (once)

- **Description:** `Keep AI coding agents (Claude Code, Codex, Cursor, Gemini CLI) from reading secrets like .env and SSH keys and from running destructive commands · el Guardián de Secretos para agentes de IA`
- **Topics:** `ai-agents`, `agent-security`, `ai-safety`, `claude-code`, `claude-code-plugin`, `codex`, `cursor`, `gemini-cli`, `secrets`, `dotenv`, `security`, `devsecops`, `guardrails`, `hooks`, `tree-sitter`, `cli`, `seguridad`, `agentes-ia`, `secretos`, `ciberseguridad`.
- **Social preview:** Settings → General → Social preview → upload `docs/assets/social-preview.png`.
- **Security:** Settings → Code security → turn on private vulnerability reporting, Dependabot alerts and secret scanning.
- **Labels:** `good first issue`, `help wanted`, `false-positive`, `new-rule`, `new-adapter` (the issue templates use the last three).
- Open issues from [good-first-issues.md](good-first-issues.md) and label them `good first issue`.
- Make the repository public when ready.

## A release

1. Update the version in `packages/secretguardian/package.json`, `packages/secretguardian/src/cli.ts`, `plugin/.claude-plugin/plugin.json` and the root `package.json` (SemVer). Bump `packages/hooks-core/package.json` only when the core changed, and keep the CLI's dependency on it in step. `npm test` checks that these agree.
2. Move "Unreleased" in `CHANGELOG.md` to `## x.y.z - YYYY-MM-DD`.
3. `npm ci && npm run build && npm test && npm run bundle:plugin`
4. Tag and create a GitHub release from the changelog: `git tag vx.y.z && git push origin vx.y.z`.

## npm (when you decide to publish)

1. `npm publish -w secretguardian-hooks-core` (only if its version is new), then `npm publish -w secretguardian`.
2. Remove the "Until then, install from source" lines from both READMEs.

## Plugin

`plugin/dist` is committed so the Claude Code plugin works from a git install. Run `npm run bundle:plugin` after changing the code; CI fails if the bundle is out of date.
