# Contributing

**English** · [Español](CONTRIBUTING.es.md)

Thanks for helping! Issues and PRs in English or Spanish are welcome. Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Setup

```bash
git clone https://github.com/hvilleg-dev/secret-guardian-guardian-de-secretos
cd secret-guardian-guardian-de-secretos
npm ci
npm run build   # copies the tree-sitter .wasm files and compiles TypeScript
npm test
npm run lint
```

Try a command against the default policy: `node packages/secretguardian/dist/cli.js check -- "git push -f"`.

Read [ARCHITECTURE.md](ARCHITECTURE.md) first; it is short.

## Add a rule pack

```bash
npm run new:pack -- kubernetes "Kubernetes"
```

This creates `packages/secretguardian/src/packs/kubernetes.ts`, a test file, and registers the pack. Then:

1. Write each rule: a unique kebab-case `id`, `severity` (`deny` or `ask`), one line in `en` and one in `es`, and a `match(cmd, ctx)` function. `cmd.name` and `cmd.args` are already unquoted and unwrapped (`sudo`, `bash -c`... are gone). Helpers like `hasFlag`, `hasShortFlag`, `positional` and `isCriticalTarget` are in `packs/helpers.ts`.
2. Add `native` prefixes only when a plain prefix is safe (it is copied into each agent's own rules).
3. In the test, add the commands that must be blocked **and** similar commands that must keep working. False positives are the most common complaint, so the second list matters as much.
4. Run `npm test` and add a line to `CHANGELOG.md` under "Unreleased".

To add a rule to a pack that already exists, edit its file in `packs/` and add cases to `test/rules.test.ts`.

## Add an agent adapter

```bash
npm run new:adapter -- windsurf "Windsurf"
```

This creates three files and registers them:

- `packages/hooks-core/src/adapters/windsurf.ts`: reads the agent's hook payload (`normalize`) and writes its reply (`format`). `detect` returns true only for payloads that clearly come from this agent.
- `packages/hooks-core/test/fixtures/windsurf/v1/shell.json`: replace it with a real payload from the agent's docs (fake values only). Add one file per event type.
- `packages/secretguardian/src/targets/windsurf.ts`: writes the agent's config files (`compile`) and tells `verify` what is installed (`layers`).

Rules for adapters:

- Link the agent's docs and the date you read them at the top of the file.
- `allow` must never approve on the person's behalf; leave the agent's own prompts in place.
- If the agent has no `ask`, turn `ask` into `deny` with a note that a person must confirm.
- Merge into config files with the helpers in `targets/shared.ts`; never drop the person's own settings.
- When a format changes later, add `fixtures/<agent>/<new-version>/` and keep the old folder.

## Report a false positive

Use the "False positive" issue template. Include the exact command and the rule id from the message. Remove real secrets first.

## Style

- TypeScript, strict mode, no new runtime dependencies without a reason in the PR. No GPL, AGPL, LGPL or SSPL dependencies (CI checks this).
- Messages people see have English and Spanish.
- Docs: write the English file first, then update its Spanish version (`*.es.md`) in the same PR.
- Never commit real secrets. Fixtures use fake values that say so.

## Releases

SemVer. Maintainers publish to npm; see [docs/RELEASING.md](docs/RELEASING.md). Found a way around SecretGuardian? Report it privately: see [SECURITY.md](SECURITY.md).
