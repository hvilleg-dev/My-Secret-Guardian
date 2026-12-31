# Good first issues

**English** · [Español](good-first-issues.es.md)

Each item is small and has a test to copy. Comment on the issue (or open one) before you start, so two people don't take the same one.

## Rule packs

1. **kubernetes pack**: `kubectl delete pvc --all`, `helm uninstall` in a `prod` namespace (ask). Run `npm run new:pack -- kubernetes`.
2. **php / laravel pack**: `php artisan migrate:fresh`, `php artisan db:wipe` (deny).
3. **rails / django pack**: `rails db:drop`, `rake db:reset`, `python manage.py flush` (deny/ask).
4. **package managers**: `npm publish`, `cargo publish`, `twine upload` (ask), so agents don't release by themselves.
5. **macOS**: `diskutil eraseDisk`, `tmutil delete` (deny).
6. **Windows**: `format C:`, `rd /s /q C:\`, `cipher /w` (deny), using the `cmd /c` parsing that already exists.
7. **credential-print**: add `heroku config`, `docker compose config` (it prints values from `.env`) and `vault kv get` (ask), with tests.

## Adapters

8. **Windsurf** hooks adapter (`npm run new:adapter -- windsurf`).
9. **Cline** hooks adapter.
10. **Grok Build terminal UI**: camelCase payloads (`toolName`, `toolInput`) and `~/.grok/hooks/*.json`.

## Parser and engine

11. `ls | xargs cat` with no file names: treat it as reading every file in the folder, like `find . -type f -exec cat {} +`.
12. `git ls-files -z | xargs -0 cat` and `grep -l TOKEN -r . | xargs cat`: check the files these list.
13. A `--json` option for `secretguardian rules`.

## Docs

14. A 20-second animated demo (GIF or asciinema) for the README: `cat .env` blocked in Claude Code, then `secretguardian verify`.
15. Translate the policy reference into Portuguese.
