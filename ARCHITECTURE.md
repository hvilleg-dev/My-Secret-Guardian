# Architecture

**English** · [Español](ARCHITECTURE.es.md)

SecretGuardian is a small core with three kinds of plug-in modules. You can add an agent or a rule pack without touching the core.

```
packages/
├── hooks-core/                 npm: secretguardian-hooks-core  (reusable by other tools)
│   └── src/
│       ├── shell/              tree-sitter parser: bash + PowerShell -> ShellCommand[]
│       ├── adapters/           ONE FILE PER AGENT: hook payload in, decision out   ◀ extension point
│       │   ├── types.ts        HookAdapter interface
│       │   ├── claude-code.ts  codex.ts  cursor.ts  gemini-cli.ts
│       │   └── index.ts        registry (registerAdapter, detectAgent)
│       ├── events.ts           HookEvent, Decision
│       └── hook.ts             runHook(): stdin -> adapter -> handler -> stdout
└── secretguardian/             npm: secretguardian  (CLI `secretguardian`)
    └── src/
        ├── policy/             .secretguardian.yml: load, validate, defaults
        ├── packs/              ONE FILE PER TOPIC: rules + protected files       ◀ extension point
        │   ├── types.ts        RulePack, CommandRule interfaces
        │   ├── helpers.ts      flag parsing, critical paths, git subcommands
        │   ├── secrets.ts  destructive.ts  git.ts  docker.ts  sql.ts  cloud.ts
        │   └── index.ts        registry (registerPack, activeRules)
        ├── targets/            ONE FILE PER AGENT: native config files            ◀ extension point
        │   ├── types.ts        Target interface
        │   ├── claude-code.ts  codex.ts  cursor.ts  gemini-cli.ts
        │   └── index.ts        registry (registerTarget)
        ├── engine/             FileMatcher (gitignore-style) + Evaluator
        ├── compile.ts          policy -> every target's files (+ lock file)
        ├── verify.ts           which protected files each agent can see
        └── cli.ts              init, compile, verify, check, hook, rules, print
plugin/                         Claude Code plugin (bundled CLI + hooks.json)
templates/                      used by `npm run new:pack` and `npm run new:adapter`
```

## Flow 1: `secretguardian compile`

```
.secretguardian.yml ─▶ Policy ─▶ packs (files + native prefixes) ─▶ each Target.compile() ─▶ files
                                                                                └▶ .secretguardian.lock.json
```

Targets merge into existing files. They never remove the person's own settings: the lock file records what SecretGuardian added, so the next compile can replace exactly that.

## Flow 2: the hook, on every tool call

```
agent ─JSON on stdin─▶ HookAdapter.normalize() ─▶ HookEvent
                                                    │
                       kind = shell ──▶ parseCommand() ─▶ ShellCommand[] ─┐
                       kind = read/write ─▶ file paths and globs ─────────┤
                                                                          ▼
                                              Evaluator: FileMatcher + active rules
                                                                          │
agent ◀─stdout/exit code── HookAdapter.format() ◀── Decision (allow | ask | deny)
```

`allow` never auto-approves: it leaves the agent's own permission prompts in place. Agents without `ask` (Codex, Gemini CLI, Cursor file reads) get `deny` with a note that a person must confirm.

## The parser

`parseCommand(text, 'bash' | 'powershell')` returns every simple command the line would run:

- Splits `&&`, `||`, `;`, pipes, subshells, `if`/`while`/`for` bodies.
- Recurses into `$(...)`, `<(...)`, `bash -c`, `sh -lc`, `eval`, `pwsh -Command`, `-EncodedCommand`, `cmd /c`, `Invoke-Expression`, and `echo '...' | sh`.
- Treats heredoc and here-string text as data, unless it is fed to a shell (`bash <<EOF`). It still finds `$(...)` inside unquoted heredocs, because the shell runs those.
- Peels wrappers (`sudo`, `env`, `timeout`, `nice`, `nohup`, `xargs`...) and records them in `via`.
- Unquotes words and marks anything with `$VAR` or `$(...)` as `dynamic`.
- For PowerShell, maps aliases (`gc`, `rm`, `iex`...) to cmdlets in `canonical`. When the grammar reports an error, a quote-aware splitter takes over so nothing is skipped.

## The evaluator

`Evaluator.checkCommand()` walks the parsed commands in order:

- **Folders:** a `cd`, `pushd` or `Set-Location` adds the new folder to the list the next commands are checked from. The starting folder stays on the list, so a `cd` inside a subshell can't hide a read.
- **Files:** each reader (`cat`, `grep`, `cp`, `Get-Content`...), input redirect, `@file` argument, `git show HEAD:file`, quoted path in inline code (`python -c`, `node -e`) and `find -exec <reader>` is checked against the protected patterns.
- **Rules:** every active rule from the packs runs on each command, from each folder.
- **Pipelines:** file names listed upstream (`ls .env*`, `find -name .env`, `echo .env`) and read downstream by `xargs` count as reads. Pack rules with `matchScript` see the whole line, for patterns like `curl | sh` and `base64 -d | sh`.
- **PowerShell .NET calls** like `[IO.File]::ReadAllText(".env")` are checked by their quoted paths.

The worst result wins: `deny` over `ask` over `allow`.

## Licenses

No GPL code: tree-sitter, tree-sitter-bash and tree-sitter-powershell are MIT, loaded as WebAssembly (no native build).

## Extension points

| You want to… | Write | Register in | Test with |
|---|---|---|---|
| Block a new kind of command | a `CommandRule` in a pack | the pack's `rules` | a row in the pack's test |
| Protect new files by default | `files` in a pack | the pack | `secretguardian verify` |
| Add a topic (Kubernetes, PHP...) | a `RulePack` | `packs/index.ts` | `npm run new:pack -- <id>` makes it |
| Support a new agent | a `HookAdapter` + a `Target` with the same id | `adapters/index.ts` + `targets/index.ts` | a fixture folder per format version; `npm run new:adapter -- <id>` makes all three |

Interfaces are in `packages/hooks-core/src/adapters/types.ts`, `packages/secretguardian/src/packs/types.ts` and `packages/secretguardian/src/targets/types.ts`. Each field has a comment.

## Fixtures per agent version

Agents change their hook format every few months. Each adapter has `packages/hooks-core/test/fixtures/<agent>/<version>/*.json` with a payload, what must be read from it and the exact reply that blocks it. When a format changes, add a new version folder instead of editing the old one, so both keep passing. The SecretGuardian hook test runs every fixture end to end.

## Reusing the hooks core

`packages/hooks-core` has no SecretGuardian-specific code, so other tools can use it to read agent hooks and parse shell commands: for example a per-turn undo for agents, or a guard for packages that agents install. It is packaged on its own as `secretguardian-hooks-core`.

## Design rules

- Fail closed in the hook: a payload that is not JSON, or an error, denies.
- Never overwrite a config file that is not valid JSON.
- No network, no telemetry.
- Every message a person sees has English and Spanish.
