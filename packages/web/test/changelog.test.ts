import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHANGELOG, newer } from '../src/changelog';

describe('version history', () => {
  it('starts with the version in package.json', () => {
    const v = (JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { version: string }).version;
    expect(CHANGELOG[0]!.version).toBe(v.replace(/\.0$/, ''));
  });
  it('is newest first, with as many English lines as Hungarian ones', () => {
    for (let i = 1; i < CHANGELOG.length; i++) expect(newer(CHANGELOG[i - 1]!.version, CHANGELOG[i]!.version)).toBe(true);
    for (const r of CHANGELOG) expect(r.en.length).toBe(r.hu.length);
  });
  it('compares versions by number', () => {
    expect(newer('0.10', '0.9')).toBe(true);
    expect(newer('0.7.2', '0.7')).toBe(true);
    expect(newer('0.7', '0.7.0')).toBe(false);
  });
});
