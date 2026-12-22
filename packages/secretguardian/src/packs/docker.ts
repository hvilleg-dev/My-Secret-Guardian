import { hasFlag, hasShortFlag } from './helpers.js';
import type { RulePack } from './types.js';

const isDocker = (name: string) => name === 'docker' || name === 'podman';

/** Docker and Podman commands that delete volumes (and the data in them). */
export const dockerPack: RulePack = {
  id: 'docker',
  en: 'Blocks pruning everything; asks before deleting volumes',
  es: 'Bloquea borrar todo con prune; pregunta antes de borrar volúmenes',
  rules: [
    {
      id: 'docker-prune-all',
      severity: 'deny',
      en: 'docker system prune -a / --volumes, docker volume prune',
      es: 'docker system prune -a / --volumes, docker volume prune',
      match: (cmd) => {
        if (!isDocker(cmd.name)) return false;
        const [a, b, ...rest] = cmd.args;
        if (a === 'system' && b === 'prune') return hasFlag(rest, '--all', '--volumes') || hasShortFlag(rest, 'a');
        return a === 'volume' && b === 'prune';
      },
      native: [['docker', 'system', 'prune', '-a'], ['docker', 'system', 'prune', '--all'], ['docker', 'volume', 'prune']],
    },
    {
      id: 'docker-volume-delete',
      severity: 'ask',
      en: 'Deleting Docker volumes (docker volume rm, compose down -v)',
      es: 'Borrar volúmenes de Docker (docker volume rm, compose down -v)',
      match: (cmd) => {
        if (!isDocker(cmd.name) && cmd.name !== 'docker-compose') return false;
        const args = cmd.name === 'docker-compose' ? ['compose', ...cmd.args] : cmd.args;
        if (args[0] === 'volume' && (args[1] === 'rm' || args[1] === 'remove')) return true;
        return args[0] === 'compose' && args.includes('down') && (hasShortFlag(args.slice(1), 'v') || args.includes('--volumes'));
      },
    },
  ],
};
