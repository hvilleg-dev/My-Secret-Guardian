# SecretGuardian · el Guardián de Secretos

**SecretGuardian keeps AI coding agents (Claude Code, Codex, Cursor, Gemini CLI) from reading your secrets, like `.env` files and SSH keys, and from running destructive commands, with one policy file.**

**El Guardián de Secretos impide que los agentes de IA para programar (Claude Code, Codex, Cursor, Gemini CLI) lean tus secretos, como archivos `.env` y llaves SSH, y que ejecuten comandos destructivos, con un solo archivo de política.**

[![CI](https://github.com/hvilleg-dev/secret-guardian-guardian-de-secretos/actions/workflows/ci.yml/badge.svg)](https://github.com/hvilleg-dev/secret-guardian-guardian-de-secretos/actions/workflows/ci.yml)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

<!-- TODO: 20-second demo GIF: `cat .env` blocked in Claude Code, then `secretguardian verify`. -->

[English](#english) · [Español](#español)

---

## English

### Install

```bash
npm install -g secretguardian && secretguardian init && secretguardian compile
```

Until the first npm release, install from source:

```bash
git clone https://github.com/hvilleg-dev/secret-guardian-guardian-de-secretos && cd secret-guardian-guardian-de-secretos && npm ci && npm run build && npm link -w secretguardian
```

**Claude Code plugin** (no npm needed):

```text
/plugin marketplace add hvilleg-dev/secret-guardian-guardian-de-secretos
/plugin install secretguardian@secretguardian
```

### Why

Every coding agent has its own rules format, and each one has gaps. Claude Code's `Read(.env)` rule does not stop `python -c "print(open('.env').read())"`. Cursor's `.cursorignore` does not cover the terminal. Codex rules only look at the command, not at the files it reads, so `cd src && cat ../.env` runs.

SecretGuardian writes **two layers** from one policy:

1. **Native rules** in each agent's own format (`permissions.deny`, `.codex/rules`, `.cursorignore`, `.geminiignore`, Gemini policies).
2. **A shell hook** that parses every command with [tree-sitter](https://tree-sitter.github.io/) before it runs. It splits `cd && ...`, `;`, pipes and subshells, looks inside `$(...)`, `bash -c`, `eval`, `pwsh -Command` and `-EncodedCommand`, peels off `sudo`, `env` and `timeout`, and treats heredoc text as data, not as commands.

### What it does and what it doesn't

| Does | Doesn't |
|---|---|
| Blocks reads of `.env`, private keys and cloud credentials in tools **and** in the shell (`cat`, `grep`, `base64`, `cp`, `< .env`, `curl -F @.env`, `python -c "open('.env')"`...) | Stop a program you run from reading files itself (`node app.js` can still load `.env`). Use a sandbox for that |
| Blocks `rm -rf` on `/`, `~` or the project, force pushes, `git reset --hard`, disk formatting, `terraform destroy`, `DROP DATABASE`... | Understand every possible way to destroy data. It covers the common ones, and you can add rules |
| Asks first (where the agent supports it) for `curl \| sh`, `git checkout -- .`, `DROP TABLE`, deleting Docker volumes | Replace code review or backups |
| Parses bash and PowerShell, including nested and encoded commands | Send anything anywhere. No telemetry, no network calls |
| Shows which protected files each agent can still see (`secretguardian verify`) | Search inside files for leaked secrets (use gitleaks for that) |

By default, recursive searches like `grep -r` are allowed, so normal work is not blocked. Turn on `hook.block_recursive_search` to block them in folders with secrets.

### Supported agents

| Agent | Native rules written | Hook |
|---|---|---|
| Claude Code | `.claude/settings.json` `permissions.deny` / `ask` | `PreToolUse` |
| OpenAI Codex CLI | `.codex/rules/secretguardian.rules` (`prefix_rule`) | `PreToolUse` in `.codex/hooks.json` |
| Cursor | `.cursorignore` block | `beforeShellExecution`, `beforeReadFile` in `.cursor/hooks.json` |
| Gemini CLI | `.geminiignore` block; policy rules with `--scope user` | `BeforeTool` in `.gemini/settings.json` |

Formats were checked against each agent's docs in December 2026. They change often, so every format has fixtures in `packages/hooks-core/test/fixtures`. See [docs/agents.md](docs/agents.md).

### Commands

```bash
secretguardian init                      # write .secretguardian.yml
secretguardian compile                   # write native rules + hooks for every agent in this project
secretguardian compile --scope user      # same, in ~/.claude, ~/.codex, ~/.cursor, ~/.gemini
secretguardian verify                    # which protected files each agent can see
secretguardian check -- "cat .env"       # test a command (exit 0 allow, 1 ask, 2 deny)
secretguardian rules                     # list packs and rules
secretguardian print codex-profile       # Codex permission profile for ~/.codex/config.toml
```

### Policy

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

### Built to be extended

SecretGuardian is a small core with plug-in modules:

- **Rule packs** (`packages/secretguardian/src/packs/`): one file per topic. `npm run new:pack -- kubernetes` creates one with a test.
- **Agent adapters** (`packages/hooks-core/src/adapters/` + `packages/secretguardian/src/targets/`): one pair per agent. `npm run new:adapter -- windsurf` creates both plus a fixture.

Read [ARCHITECTURE.md](ARCHITECTURE.md), then [CONTRIBUTING.md](CONTRIBUTING.md). Ideas for a first PR are in [docs/good-first-issues.md](docs/good-first-issues.md).

### Privacy

Everything runs on your machine. SecretGuardian has no telemetry and makes no network requests.

---

## Español

### Instalación

```bash
npm install -g secretguardian && secretguardian init && secretguardian compile
```

Hasta la primera versión en npm, instálalo desde el código:

```bash
git clone https://github.com/hvilleg-dev/secret-guardian-guardian-de-secretos && cd secret-guardian-guardian-de-secretos && npm ci && npm run build && npm link -w secretguardian
```

**Plugin de Claude Code** (sin npm):

```text
/plugin marketplace add hvilleg-dev/secret-guardian-guardian-de-secretos
/plugin install secretguardian@secretguardian
```

### Por qué

Cada agente tiene su propio formato de reglas, y todos tienen huecos. La regla `Read(.env)` de Claude Code no frena `python -c "print(open('.env').read())"`. El `.cursorignore` de Cursor no cubre la terminal. Las reglas de Codex miran el comando, no los archivos que lee, así que `cd src && cat ../.env` se ejecuta.

El Guardián de Secretos genera **dos capas** desde una sola política:

1. **Reglas nativas** en el formato de cada agente (`permissions.deny`, `.codex/rules`, `.cursorignore`, `.geminiignore`, políticas de Gemini).
2. **Un hook de consola** que analiza cada comando con [tree-sitter](https://tree-sitter.github.io/) antes de ejecutarlo. Separa `cd && ...`, `;`, tuberías y subshells; mira dentro de `$(...)`, `bash -c`, `eval`, `pwsh -Command` y `-EncodedCommand`; quita `sudo`, `env` y `timeout`; y trata el texto de un heredoc como datos, no como comandos.

### Qué hace y qué no hace

| Hace | No hace |
|---|---|
| Bloquea la lectura de `.env`, llaves privadas y credenciales de la nube en las herramientas **y** en la consola (`cat`, `grep`, `base64`, `cp`, `< .env`, `curl -F @.env`, `python -c "open('.env')"`...) | Impedir que un programa que ejecutas lea archivos por su cuenta (`node app.js` puede cargar `.env`). Para eso usa un sandbox |
| Bloquea `rm -rf` sobre `/`, `~` o el proyecto, push forzado, `git reset --hard`, formatear discos, `terraform destroy`, `DROP DATABASE`... | Conocer todas las formas de destruir datos. Cubre las comunes y puedes agregar reglas |
| Pregunta antes (si el agente lo permite) en `curl \| sh`, `git checkout -- .`, `DROP TABLE`, borrar volúmenes de Docker | Reemplazar la revisión de código ni los respaldos |
| Analiza bash y PowerShell, incluso comandos anidados y codificados | Enviar nada a ningún lado. Sin telemetría ni llamadas de red |
| Muestra qué archivos protegidos ve cada agente (`secretguardian verify`) | Buscar secretos filtrados dentro de archivos (para eso usa gitleaks) |

Por defecto las búsquedas recursivas como `grep -r` se permiten, para no frenar el trabajo normal. Activa `hook.block_recursive_search` para bloquearlas en carpetas con secretos.

### Agentes soportados

| Agente | Reglas nativas | Hook |
|---|---|---|
| Claude Code | `permissions.deny` / `ask` en `.claude/settings.json` | `PreToolUse` |
| OpenAI Codex CLI | `.codex/rules/secretguardian.rules` (`prefix_rule`) | `PreToolUse` en `.codex/hooks.json` |
| Cursor | bloque en `.cursorignore` | `beforeShellExecution` y `beforeReadFile` en `.cursor/hooks.json` |
| Gemini CLI | bloque en `.geminiignore`; reglas de política con `--scope user` | `BeforeTool` en `.gemini/settings.json` |

Los formatos se revisaron contra la documentación de cada agente en diciembre de 2026. Cambian seguido, por eso cada formato tiene fixtures en `packages/hooks-core/test/fixtures`. Más detalle en [docs/agents.md](docs/agents.md).

### Comandos

```bash
secretguardian init                      # crea .secretguardian.yml
secretguardian compile                   # reglas nativas + hooks para cada agente en este proyecto
secretguardian compile --scope user      # lo mismo en ~/.claude, ~/.codex, ~/.cursor, ~/.gemini
secretguardian verify                    # qué archivos protegidos ve cada agente
secretguardian check -- "cat .env"       # prueba un comando (sale 0 permite, 1 pregunta, 2 bloquea)
secretguardian rules                     # lista paquetes y reglas
secretguardian print codex-profile       # perfil de permisos de Codex para ~/.codex/config.toml
```

### Hecho para crecer

El Guardián de Secretos es un núcleo pequeño con módulos:

- **Paquetes de reglas** (`packages/secretguardian/src/packs/`): un archivo por tema. `npm run new:pack -- kubernetes` crea uno con su test.
- **Adaptadores de agentes** (`packages/hooks-core/src/adapters/` + `packages/secretguardian/src/targets/`): un par por agente. `npm run new:adapter -- windsurf` crea ambos y un fixture.

Lee [ARCHITECTURE.md](ARCHITECTURE.md) y luego [CONTRIBUTING.md](CONTRIBUTING.md). Hay ideas para un primer PR en [docs/good-first-issues.md](docs/good-first-issues.md).

### Privacidad

Todo corre en tu máquina. No hay telemetría ni llamadas de red.

---

MIT License. The projects that inspired this one (destructive_command_guard, cc-safety-net) were used only as references; no code was copied. / Los proyectos de referencia solo sirvieron de inspiración; no se copió código.
