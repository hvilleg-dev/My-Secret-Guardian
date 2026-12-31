# SecretGuardian

**English** · [Español](README.es.md)

**Keep AI coding agents (Claude Code, OpenAI Codex, Cursor, Gemini CLI) from reading your secrets, like `.env` files and SSH keys, and from running destructive commands. One policy file, every agent.**

[![CI](https://github.com/hvilleg-dev/My-Secret-Guardian/actions/workflows/ci.yml/badge.svg)](https://github.com/hvilleg-dev/My-Secret-Guardian/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
![Node 20+](https://img.shields.io/badge/node-%3E%3D20-339933)
![No telemetry](https://img.shields.io/badge/telemetry-none-blue)

<p align="center">
  <img src="docs/assets/banner.png" alt="SecretGuardian: one policy that keeps AI coding agents away from your secrets and destructive commands. Works with Claude Code, OpenAI Codex, Cursor and Gemini CLI." width="100%">
</p>

## Contents

- [Quick start](#quick-start)
- [See it in action](#see-it-in-action)
- [Why](#why)
- [What it does and what it doesn't](#what-it-does-and-what-it-doesnt)
- [Supported agents](#supported-agents)
- [Commands](#commands)
- [Policy](#policy)
- [How it works](#how-it-works)
- [Built to be extended](#built-to-be-extended)
- [FAQ](#faq)

## Quick start

**Claude Code plugin** (no npm needed):

```text
/plugin marketplace add hvilleg-dev/My-Secret-Guardian
/plugin install secretguardian@secretguardian
```

**Every agent, with the CLI** (after the first npm release):

```bash
npm install -g secretguardian
secretguardian init      # writes .secretguardian.yml with safe defaults
secretguardian compile   # writes native rules + a hook for each agent in this project
secretguardian verify    # shows which protected files each agent can still see
```

Until then, install from source:

```bash
git clone https://github.com/hvilleg-dev/My-Secret-Guardian
cd My-Secret-Guardian
npm ci && npm run build && npm link -w secretguardian
```

## See it in action

These are real runs against a test project with a fake `.env` (`scripts/screenshots.py` makes them again).

**Test any command against the policy.** Reads of `.env`, even through `find -exec` or `cd && bash -c`, are denied. Printing a token asks first. Normal work is allowed.

<img src="docs/assets/screenshot-check.png" alt="secretguardian check: cat .env, find -exec cat, cd src and bash -c cat ../.env and rm -rf ~ are denied; gh auth token asks; npm test is allowed" width="100%">

**Install for every agent, then confirm nothing can still see your secrets.**

<img src="docs/assets/screenshot-verify.png" alt="secretguardian compile writes files for Claude Code, Codex, Cursor and Gemini CLI; secretguardian verify shows .env and ~/.ssh blocked for all four agents" width="100%">

**What the agent receives** when it tries `cat .env | base64` in Claude Code:

<img src="docs/assets/screenshot-hook.png" alt="The hook answers Claude Code with permissionDecision deny and a reason in English and Spanish" width="100%">

## Why

Every coding agent has its own rules format, and each one has gaps:

- Claude Code's `Read(.env)` rule does not stop `python -c "print(open('.env').read())"`.
- Cursor's `.cursorignore` does not cover the terminal.
- Codex rules only look at the command, not at the files it reads, so `cd src && cat ../.env` runs.

SecretGuardian writes **two layers** from one policy:

1. **Native rules** in each agent's own format (`permissions.deny`, `.codex/rules`, `.cursorignore`, `.geminiignore`, Gemini policies).
2. **A shell hook** that parses every command with [tree-sitter](https://tree-sitter.github.io/) before it runs. It splits `cd && ...`, `;`, pipes and subshells, follows `cd` inside the line, looks inside `$(...)`, `bash -c`, `eval`, `xargs`, `find -exec`, `pwsh -Command` and `-EncodedCommand`, peels off `sudo`, `env` and `timeout`, and treats heredoc text as data, not as commands.

## What it does and what it doesn't

| Does | Doesn't |
|---|---|
| Blocks reads of `.env`, private keys and cloud credentials in the agent's tools **and** in the shell (`cat`, `grep`, `base64`, `cp`, `< .env`, `curl -F @.env`, `python -c "open('.env')"`, `find -exec cat`, `xargs cat`...) | Stop a program you run from reading files itself (`node app.js` can still load `.env`). Use a sandbox for that |
| Blocks `rm -rf` on `/`, `~` or the project, force pushes, `git reset --hard`, disk formatting, `terraform destroy`, `DROP DATABASE`... | Know every possible way to destroy data. It covers the common ones, and you can add rules |
| Asks first (where the agent supports it) for `curl \| sh`, `base64 -d \| sh`, `git checkout -- .`, `DROP TABLE`, deleting Docker volumes, printing tokens (`gh auth token`, `kubectl get secret -o yaml`) | Replace code review or backups |
| Parses bash and PowerShell, including nested and encoded commands | Send anything anywhere. No telemetry, no network calls |
| Shows which protected files each agent can still see (`secretguardian verify`) | Search inside files for leaked secrets (use [gitleaks](https://github.com/gitleaks/gitleaks) for that) |

By default, recursive searches like `grep -r` are allowed, so normal work is not blocked. Turn on `hook.block_recursive_search` to block them in folders with secrets.

**Protected by default:** `.env`, `.env.*`, `.envrc`, `.dev.vars`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa` and other SSH keys, `.npmrc`, `.pypirc`, `.netrc`, `.git-credentials`, `.pgpass`, `.terraformrc`, `*.kdbx`, `credentials.json`, `service-account*.json`, `*.tfstate`, `~/.ssh/**`, `~/.aws/credentials`, `~/.config/gcloud/**`, `~/.azure/**`, `~/.kube/config`, `~/.docker/config.json`, `~/.config/gh/hosts.yml`. Templates like `.env.example` stay readable.

## Supported agents

| Agent | Native rules written | Hook |
|---|---|---|
| Claude Code | `.claude/settings.json` `permissions.deny` / `ask` | `PreToolUse` |
| OpenAI Codex CLI | `.codex/rules/secretguardian.rules` (`prefix_rule`) | `PreToolUse` in `.codex/hooks.json` |
| Cursor | `.cursorignore` block | `beforeShellExecution`, `beforeReadFile` in `.cursor/hooks.json` |
| Gemini CLI | `.geminiignore` block; policy rules with `--scope user` | `BeforeTool` in `.gemini/settings.json` |

Formats were checked against each agent's docs in December 2026. They change often, so every format has fixtures in `packages/hooks-core/test/fixtures`. Details and known limits: [docs/agents.md](docs/agents.md).

## Commands

```bash
secretguardian init                      # write .secretguardian.yml
secretguardian compile                   # native rules + hooks for every agent in this project
secretguardian compile --scope user      # same, in ~/.claude, ~/.codex, ~/.cursor, ~/.gemini
secretguardian compile --dry-run         # show what would change
secretguardian verify                    # which protected files each agent can see
secretguardian check -- "cat .env"       # test a command (exit 0 allow, 1 ask, 2 deny)
secretguardian rules                     # list packs and rules
secretguardian print codex-profile       # Codex permission profile for ~/.codex/config.toml
```

## Policy

```yaml
version: 1
packs: [secrets, destructive, git, docker, sql, cloud]
files:
  deny: ["config/production.yml"]    # extra files; the secrets pack already covers .env and keys
  allow: [".env.example"]
commands:
  disable: [git-branch-force-delete]
  severity: { git-reset-hard: ask }
  deny:
    - prefix: "npm publish"
      reason: "Publishing is done by a person"
```

Full reference: [docs/policy.md](docs/policy.md).

## How it works

<img src="docs/assets/how-it-works.png" alt="Once, secretguardian compile turns .secretguardian.yml into native rules and a hook for each agent. On every tool call, the hook parses the command with tree-sitter, checks rules and protected files, and answers deny, ask or allow." width="100%">

`allow` never approves anything on your behalf: the agent's own permission prompts stay. Agents without `ask` get `deny` with a note that a person must confirm. More in [ARCHITECTURE.md](ARCHITECTURE.md).

## Built to be extended

SecretGuardian is a small core with plug-in modules:

- **Rule packs** (`packages/secretguardian/src/packs/`): one file per topic. `npm run new:pack -- kubernetes` creates one with a test.
- **Agent adapters** (`packages/hooks-core/src/adapters/` + `packages/secretguardian/src/targets/`): one pair per agent. `npm run new:adapter -- windsurf` creates both plus a fixture.
- **`secretguardian-hooks-core`**: the parser and hook adapters as a separate package, for other tools that need to read agent hooks.

Read [ARCHITECTURE.md](ARCHITECTURE.md), then [CONTRIBUTING.md](CONTRIBUTING.md). Ideas for a first PR are in [docs/good-first-issues.md](docs/good-first-issues.md).

## FAQ

**Does it slow the agent down?** Barely. A hook call takes about 0.2 seconds on a typical machine, most of it starting Node. The grammars are WebAssembly, so there is no native build.

**Is it a sandbox?** No. It stops the agent from asking to read a secret or run a destructive command. A program the agent starts can still read files on its own. Use it together with a sandbox and least-privilege credentials.

**It blocked something it shouldn't.** Turn the rule off or lower it to `ask` in `.secretguardian.yml`, and please open a [false positive issue](https://github.com/hvilleg-dev/My-Secret-Guardian/issues/new/choose) with the command and the rule id.

**I found a way around it.** Please report it privately: see [SECURITY.md](SECURITY.md).

## Privacy

Everything runs on your machine. SecretGuardian has no telemetry and makes no network requests.

## License

[MIT](LICENSE). The projects that inspired this one (destructive_command_guard, cc-safety-net) were used only as references; no code was copied.
