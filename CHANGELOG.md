# Changelog

All notable changes are listed here. This project follows [Semantic Versioning](https://semver.org/).

## Unreleased

- TypeScript 6.0.3 and typescript-eslint 8.79 for development. `tsconfig.base.json` now lists `"types": ["node"]`, because TypeScript 6 no longer loads `@types/node` by itself.
- Dependabot no longer proposes TypeScript 6.1 or newer, which typescript-eslint does not support yet (it breaks `npm ci`).

## 0.2.0 - 2026-12-31

The `secretguardian` CLI and the Claude Code plugin move to 0.2.0. `secretguardian-hooks-core` is unchanged and stays at 0.1.0.

### Fixed

- On Windows, `rm -rf /`, `rm -rf ~`, `rm -rf "$HOME"`, `chmod -R 777 /` and other recursive deletes of system, home or project folders were allowed, because POSIX paths (used by Git Bash, the shell agents run on Windows) were compared with Windows paths. They are blocked on every OS now, including Git Bash drive paths like `/c/Users`.

### Blocks more ways to read a protected file

- `find ... -exec cat {} \;` (also `-execdir`, `-ok`, `-okdir`), using the `-name` / `-path` tests, or every file under the start folder when there are none.
- File names piped into a reader run by `xargs`: `ls .env* | xargs cat`, `find . -name .env -print0 | xargs -0 cat`, `echo .env | xargs -I{} sh -c 'cat {}'`.
- `cd` and `Set-Location` inside one command line: `cd config && cat production.yml` now resolves the path from `config`. The starting folder is still checked, so a `cd` inside a subshell can't hide a read.
- `dd if=.env`, `cmd /c type .env`, and .NET reads in PowerShell such as `[IO.File]::ReadAllText(".env")`.

### New rules

- `credential-print` (ask, `secrets` pack): commands that print a stored token or password, like `gh auth token`, `gcloud auth print-access-token`, `aws configure get aws_secret_access_key`, `az account get-access-token`, `kubectl get secret -o yaml`, `git credential fill`, macOS `security find-generic-password -w` and 1Password `op read`.
- `decode-to-shell` (ask, `destructive` pack): decoded text piped into a shell, like `echo ... | base64 -d | sh` or `bash -c "$(... | base64 --decode)"`.

### More protected files by default (`secrets` pack)

- `.git-credentials`, `.pgpass`, `.envrc`, `.dev.vars`, `.terraformrc`, `*.kdbx`, `*.tfstate.backup`, `~/.azure/**`, `~/.config/gh/hosts.yml`.

### Project

- README and the main docs are in English, each with a Spanish version (`*.es.md`) linked at the top.
- CI runs on Linux (Node 20, 22, 24), Windows and macOS, and smoke-tests the built CLI.
- A test keeps the CLI, the npm package, the plugin and this changelog on the same version.
- README images: banner, a how-it-works diagram and screenshots of real runs (`check`, `compile` + `verify`, the hook's reply), made by `scripts/screenshots.py`; social preview image in `docs/assets/`.
- `secretguardian verify` no longer lists its own files (`.secretguardian.yml`, the lock file, the Codex rules file) as files that look like secrets.
- Code of conduct, `.gitattributes` (LF line endings), `.editorconfig`, npm `homepage`, `bugs` and `author` fields.
- Dependencies: web-tree-sitter 0.27.3 (its runtime file is now `web-tree-sitter.wasm`; the loader accepts both names), eslint 10, vitest 5, esbuild 0.28, @types/node 26. Parser output is unchanged.

## 0.1.0 - 2026-12-22

First version. / Primera versión.

- `secretguardian` CLI: `init`, `compile` (project and user scope), `verify`, `check`, `hook`, `rules`, `print codex-profile`.
- Native rules and hooks for Claude Code, OpenAI Codex CLI, Cursor and Gemini CLI.
- Rule packs: `secrets`, `destructive`, `git`, `docker`, `sql`, `cloud`.
- `secretguardian-hooks-core`: tree-sitter parser for bash and PowerShell (compound commands, substitutions, `bash -c`, `eval`, `-EncodedCommand`, heredocs as data) and hook adapters per agent, with fixtures per format version.
- Claude Code plugin and marketplace entry.
- Generators: `npm run new:pack` and `npm run new:adapter`.
