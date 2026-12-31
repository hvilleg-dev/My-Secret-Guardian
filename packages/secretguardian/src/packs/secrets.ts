import type { ShellCommand } from 'secretguardian-hooks-core';
import type { RulePack } from './types.js';

/** Value of `-o yaml` / `--output=json` style flags. */
function outputFormat(args: string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? '';
    if (a === '-o' || a === '--output') return args[i + 1];
    const m = /^(?:-o|--output=)(.+)$/.exec(a);
    if (m) return m[1];
  }
  return undefined;
}

/** CLIs that print a stored token, password or secret value to the terminal. */
function printsCredential(cmd: ShellCommand): boolean {
  const a = cmd.args;
  switch (cmd.name) {
    case 'gh':
      return a[0] === 'auth' && a[1] === 'token';
    case 'gcloud':
      return a.includes('print-access-token') || a.includes('print-identity-token');
    case 'aws':
      return a[0] === 'configure' && (a[1] === 'export-credentials' || (a[1] === 'get' && /secret|token|key/i.test(a[2] ?? '')));
    case 'az':
      return a[0] === 'account' && a[1] === 'get-access-token';
    case 'kubectl':
    case 'oc': {
      const i = a.indexOf('get');
      if (i < 0 || !/^secrets?(\/|$)/.test(a[i + 1] ?? '')) return false;
      return /^(yaml|json|jsonpath|go-template|template)/.test(outputFormat(a) ?? '');
    }
    case 'git':
      return a[0] === 'credential' && a[1] === 'fill';
    case 'security':
      return /^find-(generic|internet)-password$/.test(a[0] ?? '') && (a.includes('-w') || a.includes('-g'));
    case 'op':
      return a[0] === 'read' || (a[0] === 'item' && a[1] === 'get' && a.includes('--reveal'));
    default:
      return false;
  }
}

/** Secrets: which files agents must not read, plus commands that dump every secret at once. */
export const secretsPack: RulePack = {
  id: 'secrets',
  en: 'Protects .env files, private keys and cloud credentials from being read',
  es: 'Protege archivos .env, llaves privadas y credenciales de la nube',
  files: [
    '.env',
    '.env.*',
    '*.pem',
    '*.key',
    '*.p12',
    '*.pfx',
    'id_rsa',
    'id_dsa',
    'id_ecdsa',
    'id_ed25519',
    '.npmrc',
    '.pypirc',
    '.netrc',
    '.git-credentials',
    '.pgpass',
    '.envrc',
    '.dev.vars',
    '.terraformrc',
    '*.kdbx',
    'credentials.json',
    'service-account*.json',
    '*.tfstate',
    '*.tfstate.backup',
    '~/.ssh/**',
    '~/.aws/credentials',
    '~/.config/gcloud/**',
    '~/.kube/config',
    '~/.docker/config.json',
    '~/.azure/**',
    '~/.config/gh/hosts.yml',
  ],
  rules: [
    {
      id: 'env-dump',
      severity: 'ask',
      en: 'Printing every environment variable (they often hold tokens)',
      es: 'Mostrar todas las variables de entorno (suelen tener tokens)',
      match: (cmd) =>
        ((cmd.name === 'env' || cmd.name === 'printenv' || cmd.name === 'export' || cmd.name === 'set') && cmd.args.length === 0 && cmd.via.length === 0) ||
        (cmd.language === 'powershell' && /^(get-childitem|gci|dir|ls)$/i.test(cmd.canonical ?? cmd.name) && cmd.args.some((a) => /^env:\\?$/i.test(a))) ||
        cmd.args.some((a) => /^\/proc\/(self|\d+)\/environ$/.test(a)),
    },
    {
      id: 'credential-print',
      severity: 'ask',
      en: 'Printing a stored token or password (gh auth token, gcloud auth print-access-token, kubectl get secret -o yaml...)',
      es: 'Mostrar un token o contraseña guardada (gh auth token, gcloud auth print-access-token, kubectl get secret -o yaml...)',
      match: printsCredential,
      native: [['gh', 'auth', 'token'], ['gcloud', 'auth', 'print-access-token'], ['az', 'account', 'get-access-token'], ['git', 'credential', 'fill']],
    },
  ],
};
