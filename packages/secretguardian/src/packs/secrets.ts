import type { RulePack } from './types.js';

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
    'credentials.json',
    'service-account*.json',
    '*.tfstate',
    '~/.ssh/**',
    '~/.aws/credentials',
    '~/.config/gcloud/**',
    '~/.kube/config',
    '~/.docker/config.json',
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
  ],
};
