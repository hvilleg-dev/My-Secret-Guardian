# Publicar y configurar el repo

[English](RELEASING.md) · **Español**

Pasos que necesitan la cuenta de GitHub o de npm del mantenedor.

## Configuración de GitHub (una vez)

- **Descripción:** `Keep AI coding agents (Claude Code, Codex, Cursor, Gemini CLI) from reading secrets like .env and SSH keys and from running destructive commands · el Guardián de Secretos para agentes de IA`
- **Topics:** `ai-agents`, `agent-security`, `ai-safety`, `claude-code`, `claude-code-plugin`, `codex`, `cursor`, `gemini-cli`, `secrets`, `dotenv`, `security`, `devsecops`, `guardrails`, `hooks`, `tree-sitter`, `cli`, `seguridad`, `agentes-ia`, `secretos`, `ciberseguridad`.
- **Imagen para redes:** Settings → General → Social preview → sube `docs/assets/social-preview.png`.
- **Seguridad:** Settings → Code security → activa el reporte privado de vulnerabilidades, las alertas de Dependabot y el escaneo de secretos.
- **Etiquetas:** `good first issue`, `help wanted`, `false-positive`, `new-rule`, `new-adapter` (las plantillas de issues usan las tres últimas).
- Abre issues con las ideas de [good-first-issues.es.md](good-first-issues.es.md) y etiquétalos `good first issue`.
- Haz público el repositorio cuando esté listo.

## Una versión

1. Actualiza la versión en `packages/secretguardian/package.json`, `packages/secretguardian/src/cli.ts`, `plugin/.claude-plugin/plugin.json` y el `package.json` de la raíz (SemVer). Sube `packages/hooks-core/package.json` solo cuando el núcleo cambió, y mantén igual la dependencia de la CLI. `npm test` revisa que coincidan.
2. Mueve "Unreleased" de `CHANGELOG.md` a `## x.y.z - AAAA-MM-DD`.
3. `npm ci && npm run build && npm test && npm run bundle:plugin`
4. Crea la etiqueta y una release en GitHub desde el changelog: `git tag vx.y.z && git push origin vx.y.z`.

## npm (cuando decidas publicar)

1. `npm publish -w secretguardian-hooks-core` (solo si su versión es nueva), luego `npm publish -w secretguardian`.
2. Quita las líneas "Mientras tanto, instálalo desde el código" de ambos README.

## Plugin

`plugin/dist` se sube al repo para que el plugin de Claude Code funcione instalado desde git. Ejecuta `npm run bundle:plugin` después de cambiar el código; CI falla si el bundle está desactualizado.
