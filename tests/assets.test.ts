import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { MATERIAL_LIST } from '../src/game/materials';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const SPRITES_DIR = path.join(PUBLIC_DIR, 'assets/sprites');

describe('Nano Banana 3D visual asset integrity', () => {
  it('includes all required multi-platform App & PWA icons', () => {
    const requiredIcons = [
      'assets/app-icon-1024.png',
      'icon-512.png',
      'icon-192.png',
      'apple-touch-icon.png'
    ];
    for (const rel of requiredIcons) {
      const fullPath = path.join(PUBLIC_DIR, rel);
      expect(fs.existsSync(fullPath), `Missing icon ${rel}`).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(2000);
    }
  });

  it('includes all 20 material pod sprites and 4 special power-up sprites', () => {
    for (const mat of MATERIAL_LIST) {
      for (let i = 0; i < 4; i++) {
        const file = path.join(SPRITES_DIR, `${mat}-${i}.png`);
        expect(fs.existsSync(file), `Missing sprite ${mat}-${i}.png`).toBe(true);
        expect(fs.statSync(file).size).toBeGreaterThan(4000);
      }
    }

    for (const special of ['golden', 'pulse', 'cross', 'gem']) {
      const file = path.join(SPRITES_DIR, `special-${special}.png`);
      expect(fs.existsSync(file), `Missing special sprite ${special}`).toBe(true);
      expect(fs.statSync(file).size).toBeGreaterThan(4000);
    }
  });
});
