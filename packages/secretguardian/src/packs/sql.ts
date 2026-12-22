import type { ShellCommand } from 'secretguardian-hooks-core';
import type { RulePack } from './types.js';

const SQL_CLIENTS = new Set(['psql', 'mysql', 'mariadb', 'sqlite3', 'sqlcmd', 'mongosh', 'mongo', 'clickhouse-client', 'cockroach', 'duckdb']);

/** SQL text passed to a client: arguments plus heredocs and here-strings. */
function sqlText(cmd: ShellCommand): string {
  return [...cmd.args, ...cmd.redirects.filter((r) => r.op === '<<' || r.op === '<<<').map((r) => r.target)].join(' ');
}

/** Database commands that delete data. */
export const sqlPack: RulePack = {
  id: 'sql',
  en: 'Blocks dropping databases; asks before dropping or truncating tables',
  es: 'Bloquea borrar bases de datos; pregunta antes de borrar o vaciar tablas',
  rules: [
    {
      id: 'database-drop',
      severity: 'deny',
      en: 'Dropping a database (DROP DATABASE, dropdb, FLUSHALL)',
      es: 'Borrar una base de datos (DROP DATABASE, dropdb, FLUSHALL)',
      match: (cmd) => {
        if (cmd.name === 'dropdb') return true;
        if (cmd.name === 'redis-cli') return cmd.args.some((a) => /^flush(all|db)$/i.test(a));
        return SQL_CLIENTS.has(cmd.name) && /\bdrop\s+(database|schema)\b|dropDatabase\s*\(/i.test(sqlText(cmd));
      },
      native: [['dropdb'], ['redis-cli', 'FLUSHALL'], ['redis-cli', 'flushall']],
    },
    {
      id: 'database-drop-table',
      severity: 'ask',
      en: 'Dropping or truncating tables (DROP TABLE, TRUNCATE)',
      es: 'Borrar o vaciar tablas (DROP TABLE, TRUNCATE)',
      match: (cmd) => SQL_CLIENTS.has(cmd.name) && /\b(drop\s+table|truncate(\s+table)?\s+\w)/i.test(sqlText(cmd)),
    },
  ],
};
