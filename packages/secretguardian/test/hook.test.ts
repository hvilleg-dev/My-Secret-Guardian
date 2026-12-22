import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { handleHookPayload } from 'secretguardian-hooks-core';
import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, Evaluator } from '../src/index.js';
import { sandbox } from './helpers.js';

const fixtures = join(import.meta.dirname, '..', '..', 'hooks-core', 'test', 'fixtures');

/** Every core fixture is something SecretGuardian must block with the default policy. */
describe('hook end to end, per agent fixture', () => {
  const { root, home } = sandbox({ '.env': 'FAKE=1\n' });
  const ev = new Evaluator(DEFAULT_POLICY, root, home);
  for (const agent of readdirSync(fixtures)) {
    if (!statSync(join(fixtures, agent)).isDirectory()) continue;
    for (const version of readdirSync(join(fixtures, agent))) {
      for (const file of readdirSync(join(fixtures, agent, version))) {
        it(`blocks ${agent}/${version}/${file}`, async () => {
          const { input } = JSON.parse(readFileSync(join(fixtures, agent, version, file), 'utf8'));
          const out = await handleHookPayload(JSON.stringify({ ...input, cwd: root }), (e) => ev.evaluate(e), { agent });
          const parsed = JSON.parse(out.stdout);
          const decision = parsed.hookSpecificOutput?.permissionDecision ?? parsed.permission ?? parsed.decision;
          expect(decision).toBe('deny');
          expect(out.exitCode).toBe(0);
        });
      }
    }
  }
});
