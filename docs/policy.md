# Policy reference · Referencia de la política

The policy lives in `.secretguardian.yml` at the project root. SecretGuardian looks for it from the current folder upwards, then in `~/.secretguardian.yml`, and otherwise uses the built-in default. Create one with `secretguardian init`.

La política vive en `.secretguardian.yml` en la raíz del proyecto. Se busca desde la carpeta actual hacia arriba, luego en `~/.secretguardian.yml`, y si no hay, se usa la incluida por defecto.

```yaml
version: 1

# Rule packs to enable. Default: all of them.
packs: [secrets, destructive, git, docker, sql, cloud]

files:
  # Extra protected files, on top of what the packs protect
  deny: []
  # Exceptions to every deny pattern
  allow: [".env.example", ".env.sample", ".env.template", "*.pub"]

commands:
  disable: []            # rule ids to turn off
  severity: {}           # rule id -> deny | ask
  deny: []               # your own rules that block
  ask: []                # your own rules that ask first

hook:
  strict_reads: false            # block any command that names a protected file, not only readers like cat
  block_recursive_search: false  # block grep -r / rg and the Grep tool in folders with protected files
  on_parse_error: allow          # allow | ask | deny when a command cannot be parsed cleanly
```

## File patterns · Patrones de archivos

gitignore syntax, with one addition for the home folder:

| Pattern | Matches |
|---|---|
| `.env` | a file or folder named `.env` anywhere, inside or outside the project |
| `.env.*`, `*.pem` | names matching the glob, anywhere |
| `config/prod.yml`, `/secrets/**` | paths relative to the project root |
| `secrets/` | everything inside a `secrets` folder at the root |
| `~/.ssh/**` | paths under your home folder |

`allow` wins over `deny`. Paths in commands are resolved from the folder the command runs in, and `~`, `$HOME` and `$env:USERPROFILE` are expanded.

## Custom command rules · Reglas propias

```yaml
commands:
  deny:
    - prefix: "npm publish"                 # token by token, after sudo/env/bash -c are removed
      reason: "Publishing is done by a person / Publicar lo hace una persona"
    - regex: "--force\\b.*production"       # tested against each command's text
  ask:
    - "kubectl apply"                       # a plain string is a prefix
```

Prefix rules are also copied into each agent's native rules. Regex rules only run in the hook.

## What counts as reading a file · Qué cuenta como leer un archivo

The hook treats these as reads of a protected file:

- Readers and copiers: `cat`, `less`, `head`, `tail`, `grep`, `rg`, `sed`, `awk`, `base64`, `xxd`, `strings`, `cp`, `scp`, `rsync`, `tar`, `jq`, `source`, `curl`/`wget` (for `@file` uploads), `Get-Content`, `Select-String`, `Copy-Item`, and more.
- Input redirects: `cmd < .env`, `while read ...; done < .env`.
- Arguments like `@.env`, `--env-file=.env`, `file=@.env`, globs like `*.pem` that match a real protected file.
- `git show HEAD:.env`, `git diff -- .env`.
- Quoted paths inside inline code: `python -c "open('.env')"`, `node -e`, `ruby -e`, `perl -e`, `php -r`.
- Writing to a protected file (`> .env`) is blocked too.

Listing or deleting (`ls .env`, `rm .env`) is not a read. Turn on `strict_reads` to block every command that names a protected file.

## Severity · Severidad

`deny` blocks. `ask` asks a person where the agent supports it (Claude Code, Cursor shell commands) and blocks with an explanation elsewhere.
