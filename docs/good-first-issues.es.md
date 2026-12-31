# Ideas para tu primer PR

[English](good-first-issues.md) · **Español**

Cada idea es pequeña y tiene un test que puedes copiar. Comenta en el issue (o abre uno) antes de empezar, para que dos personas no tomen la misma.

## Paquetes de reglas

1. **Paquete kubernetes**: `kubectl delete pvc --all`, `helm uninstall` en un namespace `prod` (ask). Ejecuta `npm run new:pack -- kubernetes`.
2. **Paquete php / laravel**: `php artisan migrate:fresh`, `php artisan db:wipe` (deny).
3. **Paquete rails / django**: `rails db:drop`, `rake db:reset`, `python manage.py flush` (deny/ask).
4. **Gestores de paquetes**: `npm publish`, `cargo publish`, `twine upload` (ask), para que los agentes no publiquen por su cuenta.
5. **macOS**: `diskutil eraseDisk`, `tmutil delete` (deny).
6. **Windows**: `format C:`, `rd /s /q C:\`, `cipher /w` (deny), usando el análisis de `cmd /c` que ya existe.
7. **credential-print**: agrega `heroku config`, `docker compose config` (muestra los valores de `.env`) y `vault kv get` (ask), con tests.

## Adaptadores

8. Adaptador de hooks para **Windsurf** (`npm run new:adapter -- windsurf`).
9. Adaptador de hooks para **Cline**.
10. **Interfaz de terminal de Grok Build**: payloads en camelCase (`toolName`, `toolInput`) y `~/.grok/hooks/*.json`.

## Parser y motor

11. `ls | xargs cat` sin nombres de archivo: tratarlo como leer todos los archivos de la carpeta, igual que `find . -type f -exec cat {} +`.
12. `git ls-files -z | xargs -0 cat` y `grep -l TOKEN -r . | xargs cat`: revisar los archivos que listan.
13. Una opción `--json` para `secretguardian rules`.

## Documentación

14. Una demo animada de 20 segundos (GIF o asciinema) para el README: `cat .env` bloqueado en Claude Code y luego `secretguardian verify`.
15. Traducir la referencia de la política al portugués.
