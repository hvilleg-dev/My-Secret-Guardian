# secretguardian

Keep AI coding agents (Claude Code, OpenAI Codex, Cursor, Gemini CLI) from reading your secrets, like `.env` files and SSH keys, and from running destructive commands. One policy file, every agent.

```bash
npm install -g secretguardian
secretguardian init && secretguardian compile && secretguardian verify
```

- Native rules in each agent's own format, plus a hook that parses every shell command (bash and PowerShell) with tree-sitter before it runs.
- Blocks `cat .env`, `python -c "open('.env')"`, `find -exec cat`, `xargs cat`, `rm -rf ~`, force pushes and more. Asks first for `curl | sh` and printing tokens.
- No telemetry, no network calls.

Docs: [English](https://github.com/hvilleg-dev/secret-guardian-guardian-de-secretos#readme) · [Español](https://github.com/hvilleg-dev/secret-guardian-guardian-de-secretos/blob/main/README.es.md)

MIT
