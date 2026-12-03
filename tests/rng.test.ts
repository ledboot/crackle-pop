import { describe, expect, it } from 'vitest';

import { createSeededRng, generateRandomSeedCode, getDailySeedCode, normalizeSeedCode } from '../src/game/rng';

describe('deterministic cross-platform RNG', () => {
  it('produces identical sequences across platforms for equivalent seed strings', () => {
    const a = createSeededRng('pop-7k4m');
    const b = createSeededRng('  POP-7K4M  ');

    const seqA = Array.from({ length: 20 }, () => a());
    const seqB = Array.from({ length: 20 }, () => b());

    expect(seqA).toEqual(seqB);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('produces distinct sequences for different seeds', () => {
    const a = createSeededRng('POP-AAA1');
    const b = createSeededRng('POP-AAA2');

    const seqA = Array.from({ length: 10 }, () => a());
    const seqB = Array.from({ length: 10 }, () => b());

    expect(seqA).not.toEqual(seqB);
  });

  it('normalizes and formats daily/random seed codes safely', () => {
    expect(normalizeSeedCode(' pop_123! ')).toBe('POP123');
    expect(getDailySeedCode(new Date('2026-12-02T00:00:00Z'))).toMatch(/^DAY-\d{4}$/);
    expect(generateRandomSeedCode()).toMatch(/^POP-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
  });
});
