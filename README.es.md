# SecretGuardian · el Guardián de Secretos

[English](README.md) · **Español**

**Impide que los agentes de IA para programar (Claude Code, OpenAI Codex, Cursor, Gemini CLI) lean tus secretos, como archivos `.env` y llaves SSH, y que ejecuten comandos destructivos. Un solo archivo de política para todos los agentes.**

[![CI](https://github.com/hvilleg-dev/My-Secret-Guardian/actions/workflows/ci.yml/badge.svg)](https://github.com/hvilleg-dev/My-Secret-Guardian/actions/workflows/ci.yml)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-green)](LICENSE)
![Node 20+](https://img.shields.io/badge/node-%3E%3D20-339933)
![Sin telemetría](https://img.shields.io/badge/telemetr%C3%ADa-ninguna-blue)

<p align="center">
  <img src="docs/assets/banner.png" alt="SecretGuardian: una sola política que mantiene a los agentes de IA lejos de tus secretos y de comandos destructivos. Funciona con Claude Code, OpenAI Codex, Cursor y Gemini CLI." width="100%">
</p>

## Contenido

- [Inicio rápido](#inicio-rápido)
- [Míralo en acción](#míralo-en-acción)
- [Por qué](#por-qué)
- [Qué hace y qué no hace](#qué-hace-y-qué-no-hace)
- [Agentes soportados](#agentes-soportados)
- [Comandos](#comandos)
- [Política](#política)
- [Cómo funciona](#cómo-funciona)
- [Hecho para crecer](#hecho-para-crecer)
- [Preguntas frecuentes](#preguntas-frecuentes)

## Inicio rápido

**Plugin de Claude Code** (sin npm):

```text
/plugin marketplace add hvilleg-dev/My-Secret-Guardian
/plugin install secretguardian@secretguardian
```

**Todos los agentes, con la CLI** (después de la primera versión en npm):

```bash
npm install -g secretguardian
secretguardian init      # crea .secretguardian.yml con valores seguros
secretguardian compile   # genera reglas nativas y un hook para cada agente del proyecto
secretguardian verify    # muestra qué archivos protegidos todavía ve cada agente
```

Mientras tanto, instálalo desde el código:

```bash
git clone https://github.com/hvilleg-dev/My-Secret-Guardian
cd My-Secret-Guardian
npm ci && npm run build && npm link -w secretguardian
```

## Míralo en acción

Son ejecuciones reales sobre un proyecto de prueba con un `.env` falso (`scripts/screenshots.py` las vuelve a generar).

**Prueba cualquier comando contra la política.** Leer `.env`, incluso con `find -exec` o `cd && bash -c`, se bloquea. Mostrar un token pregunta antes. El trabajo normal se permite.

<img src="docs/assets/screenshot-check.png" alt="secretguardian check: cat .env, find -exec cat, cd src con bash -c cat ../.env y rm -rf ~ se bloquean; gh auth token pregunta; npm test se permite" width="100%">

**Instálalo para todos los agentes y confirma que ninguno ve tus secretos.**

<img src="docs/assets/screenshot-verify.png" alt="secretguardian compile escribe archivos para Claude Code, Codex, Cursor y Gemini CLI; secretguardian verify muestra .env y ~/.ssh bloqueados para los cuatro agentes" width="100%">

**Lo que recibe el agente** cuando intenta `cat .env | base64` en Claude Code:

<img src="docs/assets/screenshot-hook.png" alt="El hook le responde a Claude Code con permissionDecision deny y una razón en inglés y en español" width="100%">

## Por qué

Cada agente tiene su propio formato de reglas, y todos tienen huecos:

- La regla `Read(.env)` de Claude Code no frena `python -c "print(open('.env').read())"`.
- El `.cursorignore` de Cursor no cubre la terminal.
- Las reglas de Codex miran el comando, no los archivos que lee, así que `cd src && cat ../.env` se ejecuta.

El Guardián de Secretos genera **dos capas** desde una sola política:

1. **Reglas nativas** en el formato de cada agente (`permissions.deny`, `.codex/rules`, `.cursorignore`, `.geminiignore`, políticas de Gemini).
2. **Un hook de consola** que analiza cada comando con [tree-sitter](https://tree-sitter.github.io/) antes de ejecutarlo. Separa `cd && ...`, `;`, tuberías y subshells; sigue los `cd` dentro de la línea; mira dentro de `$(...)`, `bash -c`, `eval`, `xargs`, `find -exec`, `pwsh -Command` y `-EncodedCommand`; quita `sudo`, `env` y `timeout`; y trata el texto de un heredoc como datos, no como comandos.

## Qué hace y qué no hace

| Hace | No hace |
|---|---|
| Bloquea la lectura de `.env`, llaves privadas y credenciales de la nube en las herramientas del agente **y** en la consola (`cat`, `grep`, `base64`, `cp`, `< .env`, `curl -F @.env`, `python -c "open('.env')"`, `find -exec cat`, `xargs cat`...) | Impedir que un programa que ejecutas lea archivos por su cuenta (`node app.js` puede cargar `.env`). Para eso usa un sandbox |
| Bloquea `rm -rf` sobre `/`, `~` o el proyecto, push forzado, `git reset --hard`, formatear discos, `terraform destroy`, `DROP DATABASE`... | Conocer todas las formas de destruir datos. Cubre las comunes y puedes agregar reglas |
| Pregunta antes (si el agente lo permite) en `curl \| sh`, `base64 -d \| sh`, `git checkout -- .`, `DROP TABLE`, borrar volúmenes de Docker, mostrar tokens (`gh auth token`, `kubectl get secret -o yaml`) | Reemplazar la revisión de código ni los respaldos |
| Analiza bash y PowerShell, incluso comandos anidados y codificados | Enviar nada a ningún lado. Sin telemetría ni llamadas de red |
| Muestra qué archivos protegidos todavía ve cada agente (`secretguardian verify`) | Buscar secretos filtrados dentro de archivos (para eso usa [gitleaks](https://github.com/gitleaks/gitleaks)) |

Por defecto las búsquedas recursivas como `grep -r` se permiten, para no frenar el trabajo normal. Activa `hook.block_recursive_search` para bloquearlas en carpetas con secretos.

**Protegidos por defecto:** `.env`, `.env.*`, `.envrc`, `.dev.vars`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa` y otras llaves SSH, `.npmrc`, `.pypirc`, `.netrc`, `.git-credentials`, `.pgpass`, `.terraformrc`, `*.kdbx`, `credentials.json`, `service-account*.json`, `*.tfstate`, `~/.ssh/**`, `~/.aws/credentials`, `~/.config/gcloud/**`, `~/.azure/**`, `~/.kube/config`, `~/.docker/config.json`, `~/.config/gh/hosts.yml`. Las plantillas como `.env.example` se pueden leer.

## Agentes soportados

| Agente | Reglas nativas | Hook |
|---|---|---|
| Claude Code | `permissions.deny` / `ask` en `.claude/settings.json` | `PreToolUse` |
| OpenAI Codex CLI | `.codex/rules/secretguardian.rules` (`prefix_rule`) | `PreToolUse` en `.codex/hooks.json` |
| Cursor | bloque en `.cursorignore` | `beforeShellExecution` y `beforeReadFile` en `.cursor/hooks.json` |
| Gemini CLI | bloque en `.geminiignore`; reglas de política con `--scope user` | `BeforeTool` en `.gemini/settings.json` |

Los formatos se revisaron contra la documentación de cada agente en diciembre de 2026. Cambian seguido, por eso cada formato tiene fixtures en `packages/hooks-core/test/fixtures`. Detalles y límites conocidos: [docs/agents.es.md](docs/agents.es.md).

## Comandos

```bash
secretguardian init                      # crea .secretguardian.yml
secretguardian compile                   # reglas nativas + hooks para cada agente en este proyecto
secretguardian compile --scope user      # lo mismo en ~/.claude, ~/.codex, ~/.cursor, ~/.gemini
secretguardian compile --dry-run         # muestra qué cambiaría
secretguardian verify                    # qué archivos protegidos ve cada agente
secretguardian check -- "cat .env"       # prueba un comando (sale 0 permite, 1 pregunta, 2 bloquea)
secretguardian rules                     # lista paquetes y reglas
secretguardian print codex-profile       # perfil de permisos de Codex para ~/.codex/config.toml
```

## Política

```yaml
version: 1
packs: [secrets, destructive, git, docker, sql, cloud]
files:
  deny: ["config/production.yml"]    # archivos extra; el paquete secrets ya cubre .env y llaves
  allow: [".env.example"]
commands:
  disable: [git-branch-force-delete]
  severity: { git-reset-hard: ask }
  deny:
    - prefix: "npm publish"
      reason: "Publicar lo hace una persona"
```

Referencia completa: [docs/policy.es.md](docs/policy.es.md).

## Cómo funciona

<img src="docs/assets/how-it-works.png" alt="Una vez, secretguardian compile convierte .secretguardian.yml en reglas nativas y un hook para cada agente. En cada llamada a una herramienta, el hook analiza el comando con tree-sitter, revisa reglas y archivos protegidos y responde deny, ask o allow." width="100%">

`allow` nunca aprueba nada por ti: los avisos de permiso del propio agente se mantienen. Los agentes que no tienen `ask` reciben `deny` con una nota de que una persona debe confirmar. Más en [ARCHITECTURE.es.md](ARCHITECTURE.es.md).

## Hecho para crecer

El Guardián de Secretos es un núcleo pequeño con módulos:

- **Paquetes de reglas** (`packages/secretguardian/src/packs/`): un archivo por tema. `npm run new:pack -- kubernetes` crea uno con su test.
- **Adaptadores de agentes** (`packages/hooks-core/src/adapters/` + `packages/secretguardian/src/targets/`): un par por agente. `npm run new:adapter -- windsurf` crea ambos y un fixture.
- **`secretguardian-hooks-core`**: el parser y los adaptadores de hooks en un paquete aparte, para otras herramientas que necesiten leer los hooks de los agentes.

Lee [ARCHITECTURE.es.md](ARCHITECTURE.es.md) y luego [CONTRIBUTING.es.md](CONTRIBUTING.es.md). Hay ideas para un primer PR en [docs/good-first-issues.es.md](docs/good-first-issues.es.md).

## Preguntas frecuentes

**¿Hace más lento al agente?** Casi nada. Una llamada al hook tarda unos 0,2 segundos en una máquina común, casi todo en arrancar Node. Las gramáticas son WebAssembly, así que no hay compilación nativa.

**¿Es un sandbox?** No. Impide que el agente pida leer un secreto o ejecutar un comando destructivo. Un programa que el agente inicia todavía puede leer archivos por su cuenta. Úsalo junto con un sandbox y credenciales con el mínimo de permisos.

**Bloqueó algo que no debía.** Apaga la regla o bájala a `ask` en `.secretguardian.yml`, y abre un [issue de falso positivo](https://github.com/hvilleg-dev/My-Secret-Guardian/issues/new/choose) con el comando y el id de la regla.

**Encontré una forma de saltarlo.** Repórtala en privado: mira [SECURITY.es.md](SECURITY.es.md).

## Privacidad

Todo corre en tu máquina. No hay telemetría ni llamadas de red.

## Licencia

[MIT](LICENSE). Los proyectos que inspiraron este (destructive_command_guard, cc-safety-net) solo sirvieron de referencia; no se copió código.
