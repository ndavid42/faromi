import { describe, expect, it } from 'vitest';
import { checkRunCells, checkSetCells, meldPoints, roundRules, RuleError, type Color } from '../src/index.js';
import { run, set, t } from './helpers.js';

const COLORS: Color[] = ['red', 'blue', 'yellow', 'green'];
const runCells = (labels: string, start?: number) => run(1, 0, labels, start).cells;
const setCells = (labels: string) => set(1, 0, labels).cells;
const okRun = (labels: string, min = 3, start?: number) => expect(() => checkRunCells(runCells(labels, start), min)).not.toThrow();
const badRun = (labels: string, min = 3, start?: number) => expect(() => checkRunCells(runCells(labels, start), min)).toThrow(RuleError);

describe('runs', () => {
  it('accepts consecutive numbers of one colour', () => okRun('R4 R5 R6'));
  it('accepts 12-13-1', () => okRun('B12 B13 B1', 3, 12));
  it('refuses 13-1-2', () => {
    const cells = [
      { tile: t('B13'), pos: 13 },
      { tile: t('B1'), pos: 14 },
      { tile: t('B2'), pos: 15 },
    ];
    expect(() => checkRunCells(cells, 3)).toThrow(RuleError);
  });
  it('accepts R1 to R13 and a 1 after 13', () => okRun('R1 R2 R3 R4 R5 R6 R7 R8 R9 R10 R11 R12 R13 R1', 3, 1));
  it('refuses mixed colours', () => badRun('R4 B5 R6'));
  it('accepts jokers anywhere', () => okRun('J R5 J', 3, 4));
  it('refuses runs shorter than the round minimum', () => {
    badRun('R4 R5 R6', roundRules(3).minRun);
    okRun('R4 R5 R6 R7', roundRules(3).minRun);
    badRun('R4 R5 R6 R7', roundRules(5).minRun);
  });
});

describe('sets', () => {
  const ok = (labels: string, round: 2 | 4 | 6) =>
    expect(() => checkSetCells(setCells(labels), roundRules(round), COLORS, 'lay')).not.toThrow();
  const bad = (labels: string, round: 1 | 2 | 3 | 4 | 5 | 6) =>
    expect(() => checkSetCells(setCells(labels), roundRules(round), COLORS, 'lay')).toThrow(RuleError);

  it('allows sets of 3 or 4 different colours in round 2', () => {
    ok('R7 B7 Y7', 2);
    ok('R7 B7 Y7 G7', 2);
    bad('R7 R7 Y7', 2);
  });
  it('needs all 4 colours in round 4', () => {
    bad('R7 B7 Y7', 4);
    ok('R7 B7 Y7 G7', 4);
  });
  it('needs 5 tiles with exactly one colour twice in round 6', () => {
    ok('R5 B5 Y5 G5 G5', 6);
    bad('R5 B5 Y5 G5', 6);
    bad('R5 B5 B5 G5 G5', 6);
  });
  it('allows no sets in rounds 1, 3 and 5', () => {
    bad('R7 B7 Y7', 1);
    bad('R7 B7 Y7 G7', 3);
    bad('R7 B7 Y7 G7', 5);
  });
  it('accepts a joker with its colour', () => ok('Y8 G8 J:red B8', 4));
});

describe('meld points', () => {
  it('matches the rules doc examples', () => {
    expect(meldPoints(run(1, 0, 'G2 G3 G4'))).toBe(15);
    expect(meldPoints(run(1, 0, 'Y11 Y12 Y13 Y1', 11))).toBe(40);
    expect(meldPoints(set(1, 0, 'Y8 G8 J:red B8'))).toBe(20);
  });
});
