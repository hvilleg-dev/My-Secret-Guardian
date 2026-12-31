# Security policy

**English** · [Español](SECURITY.es.md)

## Reporting a way around SecretGuardian

If you find a way to get a protected file read, or a blocked command run, past SecretGuardian, please report it privately through GitHub's [Report a vulnerability](https://github.com/hvilleg-dev/secret-guardian-guardian-de-secretos/security/advisories/new) form (Security tab), not in a public issue.

Please include:

- the exact command or tool call,
- the agent and its version (Claude Code, Codex, Cursor, Gemini CLI),
- your OS and shell (bash, zsh, PowerShell),
- your `.secretguardian.yml`, if you changed it.

Use fake secrets only. The maintainer will answer as soon as they can. Fixes ship as a patch release, with credit in the changelog unless you prefer otherwise.

## Supported versions

Only the latest release gets fixes.

## Scope

SecretGuardian is one layer. It stops an agent from asking to read secrets or run destructive commands. It does not stop a program the agent starts from reading files on its own, and it does not replace a sandbox, least-privilege credentials or backups. Reports about those limits are welcome as ideas, but they are not vulnerabilities.
