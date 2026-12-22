# Changelog

All notable changes are listed here. This project follows [Semantic Versioning](https://semver.org/).

## Unreleased

## 0.1.0 - 2026-12-22

First version. / Primera versión.

- `secretguardian` CLI: `init`, `compile` (project and user scope), `verify`, `check`, `hook`, `rules`, `print codex-profile`.
- Native rules and hooks for Claude Code, OpenAI Codex CLI, Cursor and Gemini CLI.
- Rule packs: `secrets`, `destructive`, `git`, `docker`, `sql`, `cloud`.
- `secretguardian-hooks-core`: tree-sitter parser for bash and PowerShell (compound commands, substitutions, `bash -c`, `eval`, `-EncodedCommand`, heredocs as data) and hook adapters per agent, with fixtures per format version.
- Claude Code plugin and marketplace entry.
- Generators: `npm run new:pack` and `npm run new:adapter`.
