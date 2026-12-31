# Política de seguridad

[English](SECURITY.md) · **Español**

## Reportar una forma de saltarse el Guardián de Secretos

Si encuentras una forma de leer un archivo protegido, o de ejecutar un comando bloqueado, sin que el Guardián de Secretos lo detenga, repórtala en privado desde el formulario [Report a vulnerability](https://github.com/hvilleg-dev/secret-guardian-guardian-de-secretos/security/advisories/new) de GitHub (pestaña Security), no en un issue público.

Incluye por favor:

- el comando o la llamada a la herramienta exacta,
- el agente y su versión (Claude Code, Codex, Cursor, Gemini CLI),
- tu sistema y tu consola (bash, zsh, PowerShell),
- tu `.secretguardian.yml`, si lo cambiaste.

Usa solo secretos falsos. El mantenedor responderá lo antes posible. Las correcciones salen en una versión de parche, con crédito en el changelog salvo que prefieras lo contrario.

## Versiones con soporte

Solo la última versión recibe correcciones.

## Alcance

El Guardián de Secretos es una capa. Impide que un agente pida leer secretos o ejecutar comandos destructivos. No impide que un programa que el agente inicia lea archivos por su cuenta, y no reemplaza un sandbox, credenciales con el mínimo de permisos ni los respaldos. Los reportes sobre esos límites son bienvenidos como ideas, pero no son vulnerabilidades.
