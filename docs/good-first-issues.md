# Good first issues · Ideas para tu primer PR

Each item is small and has a test to copy. Comment on the issue (or open one) before you start, so two people don't take the same one.

Cada idea es pequeña y tiene un test que puedes copiar.

## Rule packs · Paquetes de reglas

1. **kubernetes pack**: `kubectl delete pvc --all`, `helm uninstall` in a `prod` namespace (ask). Run `npm run new:pack -- kubernetes`.
2. **php / laravel pack**: `php artisan migrate:fresh`, `php artisan db:wipe` (deny).
3. **rails / django pack**: `rails db:drop`, `rake db:reset`, `python manage.py flush` (deny/ask).
4. **package managers**: `npm publish`, `cargo publish`, `twine upload` (ask), so agents don't release by themselves.
5. **macOS**: `diskutil eraseDisk`, `tmutil delete` (deny).
6. **Windows**: `format C:`, `rd /s /q C:\`, `cipher /w` (deny), using the `cmd /c` parsing that already exists.
7. **secrets pack**: add `*.kdbx`, `.git-credentials`, `.terraformrc`, `~/.config/gh/hosts.yml` with tests.

## Adapters · Adaptadores

8. **Windsurf** hooks adapter (`npm run new:adapter -- windsurf`).
9. **Cline** hooks adapter.
10. **Grok Build terminal UI**: camelCase payloads (`toolName`, `toolInput`) and `~/.grok/hooks/*.json`.

## Parser and engine · Parser y motor

11. Track `cd` inside one command line so `cd secrets && cat prod.yml` resolves paths from the new folder.
12. Recognize `find . -name .env -exec cat {} \;` as a read.
13. `xargs cat` fed by `ls .env*`: treat as a read.
14. A `--json` option for `secretguardian rules`.

## Docs · Documentación

15. The 20-second demo GIF for the README (`cat .env` blocked in Claude Code, then `secretguardian verify`).
16. Translate the policy reference into Portuguese.
