# Arquitectura

[English](ARCHITECTURE.md) · **Español**

El Guardián de Secretos es un núcleo pequeño con tres tipos de módulos. Puedes agregar un agente o un paquete de reglas sin tocar el núcleo.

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


## Flujo 1: `secretguardian compile`

```
.secretguardian.yml ─▶ Policy ─▶ packs (files + native prefixes) ─▶ each Target.compile() ─▶ files
                                                                                └▶ .secretguardian.lock.json
```


Los targets combinan con los archivos existentes. Nunca quitan la configuración de la persona: el archivo lock registra lo que agregó el Guardián, para reemplazar solo eso en la siguiente compilación.

## Flujo 2: el hook, en cada llamada a una herramienta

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


`allow` nunca aprueba por su cuenta: deja en su lugar los avisos de permiso del propio agente. Los agentes sin `ask` (Codex, Gemini CLI, lecturas de archivos en Cursor) reciben `deny` con una nota de que una persona debe confirmar.

## El parser

`parseCommand(text, 'bash' | 'powershell')` devuelve cada comando simple que ejecutaría la línea:

- Separa `&&`, `||`, `;`, tuberías, subshells y cuerpos de `if`/`while`/`for`.
- Entra en `$(...)`, `<(...)`, `bash -c`, `sh -lc`, `eval`, `pwsh -Command`, `-EncodedCommand`, `cmd /c`, `Invoke-Expression` y `echo '...' | sh`.
- Trata el texto de heredocs y here-strings como datos, salvo que se envíe a una consola (`bash <<EOF`). Igual encuentra `$(...)` dentro de heredocs sin comillas, porque la consola los ejecuta.
- Quita envoltorios (`sudo`, `env`, `timeout`, `nice`, `nohup`, `xargs`...) y los registra en `via`.
- Quita las comillas de las palabras y marca como `dynamic` todo lo que tenga `$VAR` o `$(...)`.
- En PowerShell, traduce los alias (`gc`, `rm`, `iex`...) a cmdlets en `canonical`. Cuando la gramática reporta un error, un separador que respeta las comillas toma el control para no saltarse nada.

## El evaluador

`Evaluator.checkCommand()` recorre los comandos analizados en orden:

- **Carpetas:** un `cd`, `pushd` o `Set-Location` agrega la nueva carpeta a la lista desde la que se revisan los comandos siguientes. La carpeta inicial sigue en la lista, así que un `cd` dentro de un subshell no puede esconder una lectura.
- **Archivos:** cada lector (`cat`, `grep`, `cp`, `Get-Content`...), redirección de entrada, argumento `@archivo`, `git show HEAD:archivo`, ruta entre comillas en código en línea (`python -c`, `node -e`) y `find -exec <lector>` se compara con los patrones protegidos.
- **Reglas:** cada regla activa de los paquetes se ejecuta en cada comando, desde cada carpeta.
- **Tuberías:** los nombres de archivo listados antes (`ls .env*`, `find -name .env`, `echo .env`) y leídos después por `xargs` cuentan como lecturas. Las reglas con `matchScript` ven la línea completa, para patrones como `curl | sh` y `base64 -d | sh`.
- **Llamadas .NET en PowerShell** como `[IO.File]::ReadAllText(".env")` se revisan por sus rutas entre comillas.

Gana el peor resultado: `deny` sobre `ask` sobre `allow`.

## Licencias

Sin código GPL: tree-sitter, tree-sitter-bash y tree-sitter-powershell son MIT y se cargan como WebAssembly (sin compilación nativa).

## Puntos de extensión

| Quieres… | Escribe | Regístralo en | Pruébalo con |
|---|---|---|---|
| Bloquear un tipo nuevo de comando | una `CommandRule` en un paquete | los `rules` del paquete | una fila en el test del paquete |
| Proteger archivos nuevos por defecto | `files` en un paquete | el paquete | `secretguardian verify` |
| Agregar un tema (Kubernetes, PHP...) | un `RulePack` | `packs/index.ts` | `npm run new:pack -- <id>` lo crea |
| Soportar un agente nuevo | un `HookAdapter` + un `Target` con el mismo id | `adapters/index.ts` + `targets/index.ts` | una carpeta de fixtures por versión del formato; `npm run new:adapter -- <id>` crea los tres |

Las interfaces están en `packages/hooks-core/src/adapters/types.ts`, `packages/secretguardian/src/packs/types.ts` y `packages/secretguardian/src/targets/types.ts`. Cada campo tiene un comentario.

## Fixtures por versión de agente

Los agentes cambian el formato de sus hooks cada pocos meses. Cada adaptador tiene `packages/hooks-core/test/fixtures/<agente>/<versión>/*.json` con un payload, lo que debe leerse de él y la respuesta exacta que lo bloquea. Cuando un formato cambia, agrega una carpeta de versión nueva en lugar de editar la anterior, para que ambas sigan pasando. El test del hook ejecuta cada fixture de punta a punta.

## Reusar el núcleo de hooks

`packages/hooks-core` no tiene código propio del Guardián, así que otras herramientas pueden usarlo para leer los hooks de los agentes y analizar comandos de consola: por ejemplo, un "deshacer" por turno para agentes o un guardián para los paquetes que instalan. Se empaqueta aparte como `secretguardian-hooks-core`.

## Reglas de diseño

- El hook falla cerrado: un payload que no es JSON, o un error, bloquea.
- Nunca sobrescribe un archivo de configuración que no sea JSON válido.
- Sin red ni telemetría.
- Cada mensaje que ve una persona está en inglés y en español.
