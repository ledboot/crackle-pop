import type { Locale, MaterialId } from '../game/types';
import { detectInitialLocale, isValidLocale } from '../i18n/locale';

const STORAGE_KEY = 'crackle-pop-save-v1';

export interface SaveData {
  locale: Locale;
  material: MaterialId;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  blitzBestScore: number;
  zenTotalPopped: number;
  challengeBests: Record<string, number>;
}

const DEFAULT_SAVE: Omit<SaveData, 'locale'> = {
  material: 'bubble',
  soundEnabled: true,
  hapticsEnabled: true,
  blitzBestScore: 0,
  zenTotalPopped: 0,
  challengeBests: {}
};

export function loadSaveData(): SaveData {
  const fallbackLocale = detectInitialLocale();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, locale: fallbackLocale, challengeBests: {} };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      locale: isValidLocale(parsed.locale) ? parsed.locale : fallbackLocale,
      material: isValidMaterial(parsed.material) ? parsed.material : DEFAULT_SAVE.material,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : DEFAULT_SAVE.soundEnabled,
      hapticsEnabled:
        typeof parsed.hapticsEnabled === 'boolean' ? parsed.hapticsEnabled : DEFAULT_SAVE.hapticsEnabled,
      blitzBestScore:
        typeof parsed.blitzBestScore === 'number' && Number.isFinite(parsed.blitzBestScore)
          ? Math.max(0, Math.floor(parsed.blitzBestScore))
          : 0,
      zenTotalPopped:
        typeof parsed.zenTotalPopped === 'number' && Number.isFinite(parsed.zenTotalPopped)
          ? Math.max(0, Math.floor(parsed.zenTotalPopped))
          : 0,
      challengeBests:
        parsed.challengeBests && typeof parsed.challengeBests === 'object'
          ? { ...parsed.challengeBests }
          : {}
    };
  } catch {
    return { ...DEFAULT_SAVE, locale: fallbackLocale, challengeBests: {} };
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    // Keep only the 30 most recent challenge seeds to avoid unbounded storage growth
    const keys = Object.keys(data.challengeBests);
    if (keys.length > 30) {
      const trimmed: Record<string, number> = {};
      for (const key of keys.slice(-30)) {
        trimmed[key] = data.challengeBests[key];
      }
      data = { ...data, challengeBests: trimmed };
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore private-mode storage quota errors
  }
}

function isValidMaterial(value: unknown): value is MaterialId {
  return (
    value === 'bubble' ||
    value === 'squish' ||
    value === 'ice' ||
    value === 'mech' ||
    value === 'ceramic'
  );
}
