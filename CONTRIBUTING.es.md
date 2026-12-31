# Contribuir

[English](CONTRIBUTING.md) · **Español**

¡Gracias por ayudar! Puedes abrir issues y PRs en español o en inglés. Sigue el [código de conducta](CODE_OF_CONDUCT.es.md).

## Preparar

```bash
git clone https://github.com/hvilleg-dev/secret-guardian-guardian-de-secretos
cd secret-guardian-guardian-de-secretos
npm ci
npm run build   # copia los archivos .wasm de tree-sitter y compila TypeScript
npm test
npm run lint
```

Prueba un comando contra la política por defecto: `node packages/secretguardian/dist/cli.js check -- "git push -f"`.

Lee primero [ARCHITECTURE.es.md](ARCHITECTURE.es.md); es corto.

## Agregar un paquete de reglas

```bash
npm run new:pack -- kubernetes "Kubernetes"
```

Esto crea `packages/secretguardian/src/packs/kubernetes.ts`, un archivo de test, y registra el paquete. Luego:

1. Escribe cada regla: un `id` único en kebab-case, `severity` (`deny` o `ask`), una línea en `en` y otra en `es`, y una función `match(cmd, ctx)`. `cmd.name` y `cmd.args` ya vienen sin comillas y sin envoltorios (`sudo`, `bash -c`... ya no están). Hay ayudantes como `hasFlag`, `hasShortFlag`, `positional` e `isCriticalTarget` en `packs/helpers.ts`.
2. Agrega prefijos `native` solo cuando un prefijo simple sea seguro (se copia a las reglas propias de cada agente).
3. En el test, agrega los comandos que deben bloquearse **y** comandos parecidos que deben seguir funcionando. Los falsos positivos son la queja más común, así que la segunda lista importa igual.
4. Ejecuta `npm test` y agrega una línea en `CHANGELOG.md` bajo "Unreleased".

Para agregar una regla a un paquete que ya existe, edita su archivo en `packs/` y agrega casos en `test/rules.test.ts`.

## Agregar un adaptador de agente

```bash
npm run new:adapter -- windsurf "Windsurf"
```

Esto crea tres archivos y los registra:

- `packages/hooks-core/src/adapters/windsurf.ts`: lee el payload del hook del agente (`normalize`) y escribe su respuesta (`format`). `detect` devuelve true solo para payloads que claramente vienen de ese agente.
- `packages/hooks-core/test/fixtures/windsurf/v1/shell.json`: reemplázalo por un payload real de la documentación del agente (solo valores falsos). Agrega un archivo por tipo de evento.
- `packages/secretguardian/src/targets/windsurf.ts`: escribe los archivos de configuración del agente (`compile`) y le dice a `verify` qué está instalado (`layers`).

Reglas para adaptadores:

- Enlaza la documentación del agente y la fecha en que la leíste al inicio del archivo.
- `allow` nunca debe aprobar en nombre de la persona; deja los avisos propios del agente.
- Si el agente no tiene `ask`, convierte `ask` en `deny` con una nota de que una persona debe confirmar.
- Combina con los archivos de configuración usando los ayudantes de `targets/shared.ts`; nunca borres la configuración de la persona.
- Cuando un formato cambie, agrega `fixtures/<agente>/<versión-nueva>/` y conserva la carpeta anterior.

## Reportar un falso positivo

Usa la plantilla de issue "False positive / Falso positivo". Incluye el comando exacto y el id de la regla que aparece en el mensaje. Quita antes cualquier secreto real.

## Estilo

- TypeScript en modo estricto, sin dependencias nuevas en tiempo de ejecución sin una razón en el PR. Nada de dependencias GPL, AGPL, LGPL ni SSPL (CI lo revisa).
- Los mensajes que ve la gente están en inglés y en español.
- Documentación: escribe primero el archivo en inglés y actualiza su versión en español (`*.es.md`) en el mismo PR.
- Nunca subas secretos reales. Los fixtures usan valores falsos que lo dicen.

## Versiones

SemVer. Los mantenedores publican en npm; mira [docs/RELEASING.es.md](docs/RELEASING.es.md). ¿Encontraste cómo saltarte el Guardián? Repórtalo en privado: mira [SECURITY.es.md](SECURITY.es.md).
