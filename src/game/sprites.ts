import { MATERIAL_LIST } from './materials';
import type { MaterialId } from './types';

export type SpecialSpriteKey = 'golden' | 'pulse' | 'cross' | 'gem';

export interface SpriteBank {
  materials: Record<MaterialId, Array<HTMLImageElement | null>>;
  specials: Record<SpecialSpriteKey, HTMLImageElement | null>;
}

/**
 * Lightweight async sprite manager for Nano Banana 3D toy textures.
 * Non-blocking: renderer starts immediately with procedural fallbacks and upgrades seamlessly once decoded.
 */
export class SpriteManager {
  public readonly bank: SpriteBank;
  private loadedCount = 0;
  private totalCount = 0;

  constructor() {
    this.bank = {
      materials: {
        bubble: [null, null, null, null],
        squish: [null, null, null, null],
        ice: [null, null, null, null],
        mech: [null, null, null, null],
        ceramic: [null, null, null, null]
      },
      specials: {
        golden: null,
        pulse: null,
        cross: null,
        gem: null
      }
    };
  }

  public preloadAll(): void {
    if (typeof Image === 'undefined') return;

    for (const mat of MATERIAL_LIST) {
      for (let i = 0; i < 4; i++) {
        this.loadInto(`./assets/sprites/${mat}-${i}.png`, (img) => {
          this.bank.materials[mat][i] = img;
        });
      }
    }

    const specialKeys: SpecialSpriteKey[] = ['golden', 'pulse', 'cross', 'gem'];
    for (const key of specialKeys) {
      this.loadInto(`./assets/sprites/special-${key}.png`, (img) => {
        this.bank.specials[key] = img;
      });
    }
  }

  public getPodSprite(material: MaterialId, colorIndex: number): HTMLImageElement | null {
    const img = this.bank.materials[material]?.[colorIndex] ?? null;
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }

  public getSpecialSprite(key: SpecialSpriteKey): HTMLImageElement | null {
    const img = this.bank.specials[key];
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }

  public isReady(): boolean {
    return this.totalCount > 0 && this.loadedCount >= this.totalCount;
  }

  private loadInto(url: string, assign: (img: HTMLImageElement) => void): void {
    this.totalCount += 1;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      this.loadedCount += 1;
      assign(img);
    };
    img.onerror = () => {
      // Keep procedural Canvas fallback gracefully if asset fails
    };
    img.src = url;
  }
}
