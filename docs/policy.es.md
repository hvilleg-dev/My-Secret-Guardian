# Referencia de la política

[English](policy.md) · **Español**

La política vive en `.secretguardian.yml` en la raíz del proyecto. El Guardián la busca desde la carpeta actual hacia arriba, luego en `~/.secretguardian.yml`, y si no hay ninguna usa la incluida por defecto. Crea una con `secretguardian init`.

```yaml
version: 1

# Paquetes de reglas activos. Por defecto: todos.
packs: [secrets, destructive, git, docker, sql, cloud]

files:
  # Archivos protegidos extra, además de los que protegen los paquetes
  deny: []
  # Excepciones a todos los patrones deny
  allow: [".env.example", ".env.sample", ".env.template", "*.pub"]

commands:
  disable: []            # ids de reglas que se apagan
  severity: {}           # id de regla -> deny | ask
  deny: []               # tus propias reglas que bloquean
  ask: []                # tus propias reglas que preguntan antes

hook:
  strict_reads: false            # bloquea cualquier comando que nombre un archivo protegido, no solo lectores como cat
  block_recursive_search: false  # bloquea grep -r / rg y la herramienta Grep en carpetas con archivos protegidos
  on_parse_error: allow          # allow | ask | deny cuando un comando no se puede analizar bien
```

## Patrones de archivos

Sintaxis de gitignore, con un agregado para la carpeta personal:

| Patrón | Coincide con |
|---|---|
| `.env` | un archivo o carpeta llamado `.env` en cualquier lugar, dentro o fuera del proyecto |
| `.env.*`, `*.pem` | nombres que coinciden con el glob, en cualquier lugar |
| `config/prod.yml`, `/secrets/**` | rutas relativas a la raíz del proyecto |
| `secrets/` | todo lo que está dentro de una carpeta `secrets` en la raíz |
| `~/.ssh/**` | rutas dentro de tu carpeta personal |

`allow` gana sobre `deny`. Las rutas de los comandos se resuelven desde la carpeta donde corre el comando, siguiendo cualquier `cd` anterior en la misma línea, y se expanden `~`, `$HOME` y `$env:USERPROFILE`.

### Protegidos por el paquete `secrets`

`.env`, `.env.*`, `.envrc`, `.dev.vars`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa`, `id_dsa`, `id_ecdsa`, `id_ed25519`, `.npmrc`, `.pypirc`, `.netrc`, `.git-credentials`, `.pgpass`, `.terraformrc`, `*.kdbx`, `credentials.json`, `service-account*.json`, `*.tfstate`, `*.tfstate.backup`, `~/.ssh/**`, `~/.aws/credentials`, `~/.config/gcloud/**`, `~/.azure/**`, `~/.kube/config`, `~/.docker/config.json`, `~/.config/gh/hosts.yml`.

Si tu proyecto sube a propósito un archivo de esta lista (por ejemplo un `.envrc` sin secretos), agrégalo a `files.allow`.

## Reglas propias

```yaml
commands:
  deny:
    - prefix: "npm publish"                 # palabra por palabra, después de quitar sudo/env/bash -c
      reason: "Publicar lo hace una persona"
    - regex: "--force\\b.*production"       # se prueba contra el texto de cada comando
  ask:
    - "kubectl apply"                       # un texto simple es un prefijo
```

Las reglas de prefijo también se copian a las reglas nativas de cada agente. Las reglas regex solo corren en el hook.

## Qué cuenta como leer un archivo

El hook trata como lectura de un archivo protegido:

- Lectores y copiadores: `cat`, `less`, `head`, `tail`, `grep`, `rg`, `sed`, `awk`, `base64`, `xxd`, `strings`, `dd`, `cp`, `scp`, `rsync`, `tar`, `jq`, `source`, `curl`/`wget` (para subir con `@archivo`), `Get-Content`, `Select-String`, `Copy-Item`, `type` (en `cmd /c`), y más.
- Redirecciones de entrada: `cmd < .env`, `while read ...; done < .env`.
- Argumentos como `@.env`, `--env-file=.env`, `file=@.env`, y globs como `*.pem` que coinciden con un archivo protegido real.
- `git show HEAD:.env`, `git diff -- .env`.
- `find` ejecutando un lector: `find . -name .env -exec cat {} \;` (también `-execdir`, `-ok`, `-okdir`). Sin una prueba `-name` / `-path`, cuenta cualquier archivo protegido dentro de la carpeta inicial.
- Nombres de archivo enviados a un lector con `xargs`: `ls .env* | xargs cat`, `find . -name .env -print0 | xargs -0 cat`.
- Rutas entre comillas dentro de código en línea: `python -c "open('.env')"`, `node -e`, `ruby -e`, `perl -e`, `php -r`, y llamadas .NET en PowerShell como `[IO.File]::ReadAllText('.env')`.
- Escribir en un archivo protegido (`> .env`) también se bloquea.

Listar o borrar (`ls .env`, `rm .env`) no es leer. Activa `strict_reads` para bloquear cualquier comando que nombre un archivo protegido.

## Severidad

`deny` bloquea. `ask` le pregunta a una persona donde el agente lo permite (Claude Code, comandos de consola en Cursor) y en los demás bloquea con una explicación.
