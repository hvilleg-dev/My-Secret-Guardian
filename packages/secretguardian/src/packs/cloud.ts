import { hasFlag, hasShortFlag } from './helpers.js';
import type { RulePack } from './types.js';

/** Cloud and infrastructure commands that delete whole environments. */
export const cloudPack: RulePack = {
  id: 'cloud',
  en: 'Blocks terraform destroy, deleting Kubernetes namespaces, wiping buckets and deleting projects',
  es: 'Bloquea terraform destroy, borrar namespaces, vaciar buckets y borrar proyectos',
  rules: [
    {
      id: 'terraform-destroy',
      severity: 'deny',
      en: 'terraform / tofu destroy',
      es: 'terraform / tofu destroy',
      match: (cmd) =>
        (cmd.name === 'terraform' || cmd.name === 'tofu') &&
        (cmd.args.includes('destroy') || (cmd.args.includes('apply') && cmd.args.includes('-destroy'))),
      native: [['terraform', 'destroy'], ['tofu', 'destroy']],
    },
    {
      id: 'kubectl-delete-broad',
      severity: 'deny',
      en: 'kubectl delete of a namespace or of --all resources',
      es: 'kubectl delete de un namespace o de todos los recursos',
      match: (cmd) => {
        if (cmd.name !== 'kubectl' && cmd.name !== 'oc') return false;
        const i = cmd.args.indexOf('delete');
        if (i < 0) return false;
        const rest = cmd.args.slice(i + 1);
        return ['namespace', 'namespaces', 'ns'].includes(rest[0] ?? '') || hasFlag(rest, '--all', '--all-namespaces') || rest.includes('-A');
      },
      native: [['kubectl', 'delete', 'namespace'], ['kubectl', 'delete', 'ns']],
    },
    {
      id: 'cloud-storage-wipe',
      severity: 'deny',
      en: 'Recursive delete of cloud storage (aws s3 rm --recursive, s3 rb --force, gsutil rm -r)',
      es: 'Borrado recursivo de almacenamiento en la nube (aws s3 rm --recursive, gsutil rm -r)',
      match: (cmd) => {
        if (cmd.name === 'aws') {
          const [svc, op] = cmd.args;
          if (svc !== 's3') return false;
          return (op === 'rm' && cmd.args.includes('--recursive')) || (op === 'rb' && cmd.args.includes('--force'));
        }
        if (cmd.name === 'gsutil') return cmd.args.includes('rm') && hasShortFlag(cmd.args, 'r');
        if (cmd.name === 'gcloud') return cmd.args[0] === 'storage' && cmd.args[1] === 'rm' && hasFlag(cmd.args, '--recursive');
        return false;
      },
    },
    {
      id: 'cloud-project-delete',
      severity: 'deny',
      en: 'Deleting a whole cloud project or resource group',
      es: 'Borrar un proyecto o grupo de recursos completo en la nube',
      match: (cmd) =>
        (cmd.name === 'gcloud' && cmd.args[0] === 'projects' && cmd.args[1] === 'delete') ||
        (cmd.name === 'az' && cmd.args[0] === 'group' && cmd.args[1] === 'delete'),
      native: [['gcloud', 'projects', 'delete'], ['az', 'group', 'delete']],
    },
  ],
};
