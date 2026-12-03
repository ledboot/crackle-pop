import './style.css';

import { SoundEngine } from './audio/soundEngine';
import { CrackleEngine } from './game/engine';
import { InputController } from './game/input';
import { MATERIALS } from './game/materials';
import { CrackleRenderer } from './game/renderer';
import { getDailySeedCode, normalizeSeedCode } from './game/rng';
import { SpriteManager } from './game/sprites';
import type { FeedbackEvent, GameMode, Locale, MaterialId, RoundSummary } from './game/types';
import { getStrings, isValidLocale } from './i18n/locale';
import { HapticsBridge } from './platform/haptics';
import { initNativePlatform, syncPlatformStatusBar } from './platform/nativeInit';
import { buildChallengeUrl, shareChallenge } from './platform/share';
import { loadSaveData, persistSaveData } from './platform/storage';
import { GameHud } from './ui/hud';

function bootstrap(): void {
  const appEl = document.getElementById('app');
  if (!appEl) return;

  const save = loadSaveData();
  const urlLang = readLangFromUrl();
  let activeLocale: Locale = urlLang || save.locale;
  if (urlLang && urlLang !== save.locale) {
    save.locale = urlLang;
    persistSaveData(save);
  }

  const urlSeed = readSeedFromUrl();
  let activeMode: GameMode = urlSeed ? 'challenge' : 'blitz';
  let activeSeed = urlSeed || getDailySeedCode();

  const sound = new SoundEngine(save.soundEnabled, save.material);
  const haptics = new HapticsBridge(save.hapticsEnabled);
  const engine = new CrackleEngine();

  engine.setMaterial(save.material);
  engine.setLocale(activeLocale);
  engine.setZenTotalPopped(save.zenTotalPopped);

  const getBestFor = (mode: GameMode, seedCode: string): number => {
    if (mode === 'challenge') {
      return save.challengeBests[seedCode] ?? 0;
    }
    return save.blitzBestScore;
  };

  let hud!: GameHud;

  const startRound = (mode: GameMode, seedOverride?: string): void => {
    activeMode = mode;
    if (mode === 'challenge') {
      activeSeed = normalizeSeedCode(seedOverride || activeSeed || getDailySeedCode());
    }
    engine.resetRound(mode, mode === 'challenge' ? activeSeed : undefined, getBestFor(mode, activeSeed));
    hud.hideSummary();
    hud.update(engine.getHudSnapshot());
  };

  const handleFeedback = (event: FeedbackEvent): void => {
    switch (event.type) {
      case 'pop':
        sound.playPop(event.combo, event.chainDepth, event.fever);
        haptics.trigger(event.chainDepth > 0 ? 'wave' : event.fever ? 'medium' : 'light');
        break;
      case 'squish':
        sound.playSquish(event.pressure);
        haptics.trigger('wave');
        break;
      case 'pulse':
        sound.playShockwave('pulse');
        haptics.trigger('heavy');
        break;
      case 'cross':
        sound.playShockwave('cross');
        haptics.trigger('heavy');
        break;
      case 'fever_start':
        sound.playFeverStart();
        haptics.trigger('success');
        break;
      case 'refill':
        sound.playRefillWave();
        haptics.trigger('medium');
        break;
      case 'round_end':
        sound.playRoundEnd();
        haptics.trigger(event.isNewBest ? 'success' : 'medium');
        break;
      case 'fever_end':
        break;
    }
  };

  const handleRoundFinished = (summary: RoundSummary): void => {
    if (summary.mode === 'challenge') {
      const prev = save.challengeBests[summary.seedCode] ?? 0;
      if (summary.score > prev) {
        save.challengeBests[summary.seedCode] = summary.score;
        persistSaveData(save);
      }
    } else if (summary.mode === 'blitz') {
      if (summary.score > save.blitzBestScore) {
        save.blitzBestScore = summary.score;
        persistSaveData(save);
      }
    }
    hud.showSummary(summary);
  };

  engine.setCallbacks({
    onFeedback: handleFeedback,
    onRoundFinished: handleRoundFinished
  });

  hud = new GameHud(
    appEl,
    {
      onSelectMaterial: (material: MaterialId) => {
        sound.unlock();
        save.material = material;
        persistSaveData(save);
        engine.setMaterial(material);
        sound.setMaterial(material);
        hud.applyMaterialTheme(material);
        const palette = MATERIALS[material];
        void syncPlatformStatusBar(palette.isDark, palette.pageBg);
        sound.playPop(4, 0, false);
        haptics.trigger('light');
      },
      onSelectMode: (mode: GameMode) => {
        sound.unlock();
        if (mode === activeMode && engine.getPhase() !== 'finished') return;
        startRound(mode, mode === 'challenge' ? activeSeed : undefined);
        haptics.trigger('light');
      },
      onToggleLocale: () => {
        sound.unlock();
        activeLocale = activeLocale === 'zh' ? 'en' : 'zh';
        save.locale = activeLocale;
        persistSaveData(save);
        engine.setLocale(activeLocale);
        hud.setLocale(activeLocale);
        hud.update(engine.getHudSnapshot());
        haptics.trigger('light');
      },
      onToggleSound: () => {
        save.soundEnabled = !save.soundEnabled;
        persistSaveData(save);
        sound.setEnabled(save.soundEnabled);
        hud.setSoundState(save.soundEnabled);
        if (save.soundEnabled) {
          sound.unlock();
          sound.playPop(2, 0, false);
        }
      },
      onToggleHaptics: () => {
        save.hapticsEnabled = !save.hapticsEnabled;
        persistSaveData(save);
        haptics.setEnabled(save.hapticsEnabled);
        hud.setHapticsState(save.hapticsEnabled);
        if (save.hapticsEnabled) {
          haptics.trigger('medium');
        }
      },
      onRefillZen: () => {
        sound.unlock();
        engine.refillFullSheet(true);
      },
      onRestart: () => {
        sound.unlock();
        startRound(activeMode, activeMode === 'challenge' ? activeSeed : undefined);
        haptics.trigger('light');
      },
      onApplySeed: (seedCode: string) => {
        sound.unlock();
        activeSeed = normalizeSeedCode(seedCode);
        startRound('challenge', activeSeed);
        hud.showToast(getStrings(activeLocale).share.toastLoadedSeed(activeSeed));
      },
      onShareChallenge: async (summary?: RoundSummary) => {
        const s = getStrings(activeLocale).share;
        const seedCode = summary?.mode === 'challenge' ? summary.seedCode : activeSeed;
        const url = buildChallengeUrl(seedCode);
        const text = summary
          ? s.summaryText(summary.score.toLocaleString(), summary.bestCombo, seedCode)
          : s.inviteText(seedCode);

        const result = await shareChallenge({
          title: s.title,
          text,
          url
        });

        if (result === 'shared') {
          hud.showToast(s.toastShared);
        } else if (result === 'copied') {
          hud.showToast(s.toastCopied);
        } else {
          hud.showToast(s.toastFallback(seedCode));
        }
      }
    },
    save.soundEnabled,
    save.hapticsEnabled,
    activeLocale
  );

  // Initialize theme + native status bar
  const initialPalette = MATERIALS[save.material];
  hud.applyMaterialTheme(save.material);
  void initNativePlatform(initialPalette.isDark, initialPalette.pageBg);

  const sprites = new SpriteManager();
  sprites.preloadAll();

  const renderer = new CrackleRenderer(hud.canvas, sprites);
  const input = new InputController(hud.canvas, engine, renderer, {
    onFirstGesture: () => sound.unlock(),
    onQuickRestart: () => startRound(activeMode, activeMode === 'challenge' ? activeSeed : undefined)
  });

  // Responsive canvas sizing across phone portrait, tablet, desktop, and screen rotation
  const syncCanvasSize = () => {
    const rect = hud.stageEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      renderer.resize(rect.width, rect.height);
    }
  };
  syncCanvasSize();

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => syncCanvasSize());
    ro.observe(hud.stageEl);
  }
  window.addEventListener('resize', syncCanvasSize);

  // Start initial round right away (zero splash screen!)
  startRound(activeMode, activeMode === 'challenge' ? activeSeed : undefined);

  // Persist Zen total cleanly on throttle / background
  let lastSavedZenTotal = save.zenTotalPopped;
  let lastHudSyncAt = 0;
  let lastFrameAt = performance.now();

  const tick = (now: number) => {
    const dtMs = Math.min(50, Math.max(0, now - lastFrameAt));
    lastFrameAt = now;

    engine.step(dtMs);
    input.updateTrails(dtMs / 1000);
    renderer.render(engine, input.trails, now / 1000);

    // Sync lightweight DOM telemetry at ~20Hz to keep main thread crisp
    if (now - lastHudSyncAt >= 48) {
      lastHudSyncAt = now;
      hud.update(engine.getHudSnapshot());

      const zenNow = engine.getZenTotalPopped();
      if (zenNow !== lastSavedZenTotal) {
        lastSavedZenTotal = zenNow;
        save.zenTotalPopped = zenNow;
        persistSaveData(save);
      }
    }

    window.requestAnimationFrame(tick);
  };

  window.requestAnimationFrame(tick);

  if (urlSeed) {
    hud.showToast(getStrings(activeLocale).share.toastLoadedChallenge(activeSeed));
  }
}

function readSeedFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const seed = params.get('seed');
    return seed ? normalizeSeedCode(seed) : null;
  } catch {
    return null;
  }
}

function readLangFromUrl(): Locale | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const lang = params.get('lang')?.toLowerCase();
    return isValidLocale(lang) ? lang : null;
  } catch {
    return null;
  }
}

bootstrap();
