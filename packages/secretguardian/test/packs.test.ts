import { describe, expect, it } from 'vitest';
import { listPacks, normalizePolicy, PolicyError, registerPack, parsePolicy, DEFAULT_POLICY_YAML, DEFAULT_POLICY } from '../src/index.js';

describe('rule packs', () => {
  it('have unique kebab-case ids and text in both languages', () => {
    const ids = listPacks().flatMap((p) => p.rules.map((r) => r.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of listPacks()) {
      expect(p.en && p.es).toBeTruthy();
      for (const r of p.rules) {
        expect(r.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        expect(r.en.length).toBeGreaterThan(5);
        expect(r.es.length).toBeGreaterThan(5);
        expect(r.match ?? r.matchScript).toBeTypeOf('function');
      }
    }
  });

  it('refuses a pack that reuses a rule id', () => {
    expect(() => registerPack({ id: 'dup', en: 'x', es: 'x', rules: [{ id: 'git-reset-hard', severity: 'deny', en: 'x', es: 'x', match: () => false }] })).toThrow(/already exists/);
  });
});

describe('policy file', () => {
  it('the init template parses to the default policy', () => {
    expect(parsePolicy(DEFAULT_POLICY_YAML)).toEqual(DEFAULT_POLICY);
  });
  it('rejects unknown packs and bad values', () => {
    expect(() => normalizePolicy({ packs: ['nope'] })).toThrow(PolicyError);
    expect(() => normalizePolicy({ commands: { severity: { x: 'maybe' } } })).toThrow(PolicyError);
    expect(() => normalizePolicy({ commands: { deny: [{ regex: '(' }] } })).toThrow(PolicyError);
    expect(() => parsePolicy('version: 2')).toThrow(PolicyError);
  });
});
