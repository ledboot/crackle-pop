import { describe, expect, it } from 'vitest';

import { CrackleEngine } from '../src/game/engine';
import { MATERIAL_LIST } from '../src/game/materials';
import { detectInitialLocale, getStrings } from '../src/i18n/locale';

describe('bilingual zh/en localization', () => {
  it('detects zh vs en cleanly from system language lists', () => {
    expect(detectInitialLocale(['zh-CN', 'en-US'])).toBe('zh');
    expect(detectInitialLocale(['zh-Hant-TW'])).toBe('zh');
    expect(detectInitialLocale(['en-US'])).toBe('en');
    expect(detectInitialLocale(['ja-JP', 'en'])).toBe('en');
  });

  it('provides complete material labels and non-empty strings for both locales', () => {
    for (const locale of ['zh', 'en'] as const) {
      const t = getStrings(locale);
      expect(t.brandTitle.length).toBeGreaterThan(0);
      expect(t.modes.blitz.length).toBeGreaterThan(0);
      expect(t.modes.zen.length).toBeGreaterThan(0);
      expect(t.modes.challenge.length).toBeGreaterThan(0);

      for (const id of MATERIAL_LIST) {
        expect(t.materialNames[id].name.length).toBeGreaterThan(0);
        expect(t.materialNames[id].short.length).toBeGreaterThan(0);
      }
    }
  });

  it('emits localized floating callouts in engine when switching between zh and en', () => {
    const engine = new CrackleEngine();
    engine.setLocale('en');
    engine.resetRound('zen', 'I18N-TEST', 0);

    engine.pods[14].state = 'inflated';
    engine.pods[14].kind = 'pulse';
    engine.interactPod(14);
    expect(engine.floatingTexts.some((f) => f.text === getStrings('en').callouts.pulse)).toBe(true);

    engine.setLocale('zh');
    engine.pods[20].state = 'inflated';
    engine.pods[20].kind = 'cross';
    engine.interactPod(20);
    expect(engine.floatingTexts.some((f) => f.text === getStrings('zh').callouts.cross)).toBe(true);
  });
});
