# Releasing and repo setup · Publicar y configurar el repo

Steps that need the maintainer's own GitHub or npm account.

## GitHub settings (once)

- Topics: `ai-agents`, `agent-security`, `claude-code`, `codex`, `cursor`, `gemini-cli`, `secrets`, `dotenv`, `security`, `devsecops`, `hooks`, `tree-sitter`, `seguridad`, `agentes-ia`, `secretos`, `ciberseguridad`.
- Labels: `good first issue`, `help wanted`, `false-positive`, `new-rule`, `new-adapter` (the issue templates use the last three).
- Open issues from [good-first-issues.md](good-first-issues.md) and label them `good first issue`.
- Make the repository public when ready.

## npm

1. Update the version in both `packages/*/package.json` (SemVer) and move "Unreleased" in `CHANGELOG.md` to the new version.
2. `npm ci && npm run build && npm test`
3. `npm publish -w secretguardian-hooks-core` then `npm publish -w secretguardian`.
4. `git tag v0.x.y && git push --tags`, and create a GitHub release from the changelog.

## Plugin

`plugin/dist` is committed so the Claude Code plugin works from a git install. Run `npm run bundle:plugin` after changing the code; CI fails if the bundle is out of date.
