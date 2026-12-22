import { gitSubcommand, hasShortFlag, positional } from './helpers.js';
import type { RulePack } from './types.js';

/** git commands that lose work or rewrite shared history. */
export const gitPack: RulePack = {
  id: 'git',
  en: 'Blocks force pushes, reset --hard and clean -f; asks before discarding work',
  es: 'Bloquea push forzado, reset --hard y clean -f; pregunta antes de descartar trabajo',
  rules: [
    {
      id: 'git-push-force',
      severity: 'deny',
      en: 'git push --force (use --force-with-lease if you really need it)',
      es: 'git push --force (usa --force-with-lease si de verdad lo necesitas)',
      match: (cmd) => {
        const sub = gitSubcommand(cmd);
        if (!sub || sub[0] !== 'push') return false;
        const rest = sub.slice(1);
        return rest.includes('--force') || hasShortFlag(rest, 'f') || rest.includes('--mirror') || rest.some((a) => /^\+./.test(a));
      },
      native: [['git', 'push', '--force'], ['git', 'push', '-f']],
    },
    {
      id: 'git-reset-hard',
      severity: 'deny',
      en: 'git reset --hard throws away uncommitted work',
      es: 'git reset --hard borra el trabajo sin commit',
      match: (cmd) => {
        const sub = gitSubcommand(cmd);
        return !!sub && sub[0] === 'reset' && sub.includes('--hard');
      },
      native: [['git', 'reset', '--hard']],
    },
    {
      id: 'git-clean-force',
      severity: 'deny',
      en: 'git clean -f deletes untracked files for good',
      es: 'git clean -f borra para siempre los archivos sin seguimiento',
      match: (cmd) => {
        const sub = gitSubcommand(cmd);
        if (!sub || sub[0] !== 'clean') return false;
        const rest = sub.slice(1);
        if (rest.includes('--dry-run') || hasShortFlag(rest, 'n')) return false;
        return rest.includes('--force') || hasShortFlag(rest, 'f');
      },
      native: [['git', 'clean', '-f'], ['git', 'clean', '-fd'], ['git', 'clean', '-fdx'], ['git', 'clean', '-xdf']],
    },
    {
      id: 'git-discard-changes',
      severity: 'ask',
      en: 'Discarding all local changes (git checkout -- . / git restore .)',
      es: 'Descartar todos los cambios locales (git checkout -- . / git restore .)',
      match: (cmd) => {
        const sub = gitSubcommand(cmd);
        if (!sub) return false;
        const pos = positional(sub.slice(1));
        if (sub[0] === 'checkout') return sub.includes('--') && pos.some((p) => p === '.' || p === ':/');
        if (sub[0] === 'restore') return !sub.includes('--staged') && pos.some((p) => p === '.' || p === ':/');
        return false;
      },
    },
    {
      id: 'git-branch-force-delete',
      severity: 'ask',
      en: 'Force-deleting a branch (git branch -D)',
      es: 'Borrar una rama a la fuerza (git branch -D)',
      match: (cmd) => {
        const sub = gitSubcommand(cmd);
        return !!sub && sub[0] === 'branch' && (sub.includes('-D') || (sub.includes('--delete') && sub.includes('--force')));
      },
    },
    {
      id: 'git-stash-destroy',
      severity: 'ask',
      en: 'Dropping or clearing stashed work',
      es: 'Borrar trabajo guardado con git stash',
      match: (cmd) => {
        const sub = gitSubcommand(cmd);
        return !!sub && sub[0] === 'stash' && (sub[1] === 'drop' || sub[1] === 'clear');
      },
    },
    {
      id: 'git-rewrite-history',
      severity: 'ask',
      en: 'Rewriting history (git filter-branch / filter-repo)',
      es: 'Reescribir el historial (git filter-branch / filter-repo)',
      match: (cmd) => {
        const sub = gitSubcommand(cmd);
        return !!sub && (sub[0] === 'filter-branch' || sub[0] === 'filter-repo');
      },
    },
  ],
};
