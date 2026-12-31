import type { ShellCommand } from 'secretguardian-hooks-core';
import { hasFlag, hasShortFlag, isCriticalTarget, isRecursive, nameOf, positional } from './helpers.js';
import type { RulePack } from './types.js';

const NET_FETCH = new Set(['curl', 'wget', 'invoke-webrequest', 'invoke-restmethod', 'http', 'https']);
const SCRIPT_RUNNERS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'python', 'python3', 'node', 'perl', 'ruby', 'pwsh', 'powershell', 'invoke-expression']);
/** True for commands that decode hidden text: `base64 -d`, `xxd -r`, `openssl enc -d`... */
function decodes(cmd: ShellCommand): boolean {
  const n = nameOf(cmd);
  if (n === 'base64' || n === 'base32' || n === 'basenc') return hasFlag(cmd.args, '-d', '--decode', '-D');
  if (n === 'xxd') return hasShortFlag(cmd.args, 'r');
  if (n === 'openssl') return cmd.args.includes('-d') && (cmd.args.includes('base64') || cmd.args.includes('enc'));
  return n === 'uudecode';
}
const DISK = /^\/dev\/(sd|hd|nvme|disk|rdisk|mmcblk|xvd|vd)/;

/** Destructive commands that wipe files, disks or the machine. */
export const destructivePack: RulePack = {
  id: 'destructive',
  en: 'Blocks rm -rf on important folders, disk formatting, fork bombs and curl | sh',
  es: 'Bloquea rm -rf en carpetas importantes, formatear discos, fork bombs y curl | sh',
  rules: [
    {
      id: 'rm-recursive-critical',
      severity: 'deny',
      en: 'Recursive delete of /, your home folder, the current folder or a parent of it',
      es: 'Borrado recursivo de /, tu carpeta personal, la carpeta actual o una superior',
      match: (cmd, ctx) =>
        cmd.name === 'rm' &&
        (hasFlag(cmd.args, '--no-preserve-root') ||
          (isRecursive(cmd.args) && positional(cmd.args).some((t) => isCriticalTarget(t, ctx)))),
      native: [
        ['rm', '-rf', '/'], ['rm', '-fr', '/'], ['rm', '-rf', '/*'], ['rm', '-rf', '~'], ['rm', '-rf', '~/'],
        ['rm', '-rf', '$HOME'], ['rm', '-rf', '.'], ['rm', '-rf', '*'], ['rm', '-rf', '..'], ['rm', '--no-preserve-root'],
      ],
    },
    {
      id: 'rm-recursive-variable',
      severity: 'ask',
      en: 'Recursive delete whose target uses a variable that could be empty',
      es: 'Borrado recursivo con una variable que podría estar vacía',
      match: (cmd) => cmd.name === 'rm' && cmd.dynamic && isRecursive(cmd.args) && positional(cmd.args).some((t) => t.includes('$')),
    },
    {
      id: 'remove-item-recursive-critical',
      severity: 'deny',
      en: 'PowerShell Remove-Item -Recurse on a drive root, your profile or the current folder',
      es: 'Remove-Item -Recurse de PowerShell sobre la raíz de un disco, tu perfil o la carpeta actual',
      match: (cmd, ctx) =>
        cmd.language === 'powershell' &&
        nameOf(cmd) === 'remove-item' &&
        cmd.args.some((a) => /^-r(e(c(u(r(s(e)?)?)?)?)?)?$/i.test(a)) &&
        positional(cmd.args).some((t) => isCriticalTarget(t, ctx)),
    },
    {
      id: 'disk-format',
      severity: 'deny',
      en: 'Formatting or overwriting a disk (mkfs, wipefs, dd to a device, Format-Volume)',
      es: 'Formatear o sobrescribir un disco (mkfs, wipefs, dd a un dispositivo, Format-Volume)',
      match: (cmd) =>
        /^mkfs(\..+)?$/.test(cmd.name) ||
        cmd.name === 'wipefs' ||
        ['format-volume', 'clear-disk', 'initialize-disk'].includes(nameOf(cmd)) ||
        (cmd.name === 'dd' && cmd.args.some((a) => a.startsWith('of=') && DISK.test(a.slice(3)))) ||
        (cmd.name === 'shred' && cmd.args.some((a) => a.startsWith('/dev/'))),
      native: [['mkfs'], ['wipefs']],
    },
    {
      id: 'redirect-to-disk',
      severity: 'deny',
      en: 'Writing output straight onto a disk device',
      es: 'Escribir salida directamente sobre un disco',
      match: (cmd) => cmd.redirects.some((r) => /^(\d?>|>>|&>)/.test(r.op) && DISK.test(r.target)),
    },
    {
      id: 'chmod-recursive-critical',
      severity: 'deny',
      en: 'Recursive chmod/chown on /, your home folder or the current folder',
      es: 'chmod/chown recursivo sobre /, tu carpeta personal o la carpeta actual',
      match: (cmd, ctx) =>
        ['chmod', 'chown', 'chgrp'].includes(cmd.name) &&
        hasShortFlag(cmd.args, 'R') &&
        positional(cmd.args).slice(1).some((t) => isCriticalTarget(t, ctx)),
      native: [['chmod', '-R', '777', '/']],
    },
    {
      id: 'fork-bomb',
      severity: 'deny',
      en: 'A shell function that calls itself (fork bomb pattern)',
      es: 'Una función de shell que se llama a sí misma (patrón de fork bomb)',
      matchScript: (ctx) => ctx.result.recursiveFunctions.length > 0,
    },
    {
      id: 'pipe-to-shell',
      severity: 'ask',
      en: 'Running a script downloaded from the internet (curl | sh)',
      es: 'Ejecutar un script descargado de internet (curl | sh)',
      matchScript: (ctx) => {
        const byPipe = new Map<number, ShellCommand[]>();
        for (const c of ctx.result.commands) {
          if (c.pipeline === undefined) continue;
          byPipe.set(c.pipeline, [...(byPipe.get(c.pipeline) ?? []), c]);
        }
        for (const list of byPipe.values()) {
          const sorted = [...list].sort((a, b) => (a.pipelineIndex ?? 0) - (b.pipelineIndex ?? 0));
          const at = sorted.findIndex((c) => NET_FETCH.has(nameOf(c)));
          if (at >= 0 && sorted.slice(at + 1).some((c) => SCRIPT_RUNNERS.has(nameOf(c)))) return true;
        }
        // iex (iwr https://...) or bash -c "$(curl ...)"
        return ctx.result.commands.some(
          (c) =>
            (SCRIPT_RUNNERS.has(nameOf(c)) || c.name === 'eval') &&
            c.args.some((a) => /\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b/i.test(a)),
        );
      },
    },
    {
      id: 'decode-to-shell',
      severity: 'ask',
      en: 'Running hidden code: decoded text piped into a shell (base64 -d | sh)',
      es: 'Ejecutar código oculto: texto decodificado enviado a una consola (base64 -d | sh)',
      matchScript: (ctx) => {
        const byPipe = new Map<number, ShellCommand[]>();
        for (const c of ctx.result.commands) {
          if (c.pipeline === undefined) continue;
          byPipe.set(c.pipeline, [...(byPipe.get(c.pipeline) ?? []), c]);
        }
        for (const list of byPipe.values()) {
          const sorted = [...list].sort((a, b) => (a.pipelineIndex ?? 0) - (b.pipelineIndex ?? 0));
          const at = sorted.findIndex(decodes);
          if (at >= 0 && sorted.slice(at + 1).some((c) => SCRIPT_RUNNERS.has(nameOf(c)))) return true;
        }
        // bash -c "$(echo ... | base64 -d)" or eval "$(... | base64 --decode)"
        return ctx.result.commands.some(
          (c) => (SCRIPT_RUNNERS.has(nameOf(c)) || c.name === 'eval') && c.args.some((a) => /\b(base64|base32)\s+(-d|-D|--decode)\b|\bxxd\s+-r/.test(a)),
        );
      },
    },
  ],
};
