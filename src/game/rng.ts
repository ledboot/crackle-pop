const SEED_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Normalizes a human-typed or URL seed code into a clean uppercase identifier
 * so iOS, Android, and Web players always resolve to the exact same sequence.
 */
export function normalizeSeedCode(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 14);
  return cleaned || getDailySeedCode();
}

export function getDailySeedCode(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `DAY-${month}${day}`;
}

export function generateRandomSeedCode(): string {
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += SEED_ALPHABET[Math.floor(Math.random() * SEED_ALPHABET.length)];
  }
  return `POP-${suffix}`;
}

/**
 * FNV-1a 32-bit string hash for deterministic cross-platform seeding.
 */
export function hashSeed(seed: string): number {
  const normalized = normalizeSeedCode(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < normalized.length; i++) {
    h ^= normalized.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Mulberry32 deterministic PRNG returning values in [0, 1).
 */
export function createSeededRng(seed: string): () => number {
  let state = hashSeed(seed) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
