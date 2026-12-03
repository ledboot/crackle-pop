import { MATERIAL_LIST, MATERIALS } from '../game/materials';
import { generateRandomSeedCode, getDailySeedCode, normalizeSeedCode } from '../game/rng';
import type { GameMode, HudSnapshot, Locale, MaterialId, RoundSummary } from '../game/types';
import { getStrings } from '../i18n/locale';

export interface HudActions {
  onSelectMaterial: (material: MaterialId) => void;
  onSelectMode: (mode: GameMode) => void;
  onToggleLocale: () => void;
  onToggleSound: () => void;
  onToggleHaptics: () => void;
  onRefillZen: () => void;
  onRestart: () => void;
  onApplySeed: (seedCode: string) => void;
  onShareChallenge: (summary?: RoundSummary) => Promise<void>;
}

export class GameHud {
  private root: HTMLElement;
  private actions: HudActions;
  private locale: Locale;
  private soundEnabled: boolean;
  private hapticsEnabled: boolean;

  public readonly canvas: HTMLCanvasElement;
  public readonly stageEl: HTMLElement;

  private brandTitleEl!: HTMLElement;
  private materialGroupEl!: HTMLElement;
  private materialButtons = new Map<MaterialId, HTMLButtonElement>();
  private modeBarEl!: HTMLElement;
  private modeButtons = new Map<GameMode, HTMLButtonElement>();
  private langBtn!: HTMLButtonElement;
  private soundBtn!: HTMLButtonElement;
  private hapticsBtn!: HTMLButtonElement;
  private restartBtn!: HTMLButtonElement;

  private timerEl!: HTMLElement;
  private scoreEl!: HTMLElement;
  private subStatEl!: HTMLElement;
  private comboEl!: HTMLElement;
  private zenRefillBtn!: HTMLButtonElement;
  private statusHintEl!: HTMLElement;
  private feverFillEl!: HTMLElement;
  private feverLabelEl!: HTMLElement;

  private challengeBarEl!: HTMLElement;
  private seedCaptionEl!: HTMLElement;
  private seedBadgeEl!: HTMLElement;
  private seedEditBtn!: HTMLButtonElement;
  private seedShareBtn!: HTMLButtonElement;

  private summaryOverlayEl!: HTMLElement;
  private summaryContentEl!: HTMLElement;
  private seedModalEl!: HTMLElement;
  private seedSheetEl!: HTMLElement;
  private seedTitleEl!: HTMLElement;
  private seedDescEl!: HTMLElement;
  private seedInputEl!: HTMLInputElement;
  private seedDailyBtn!: HTMLButtonElement;
  private seedRandomBtn!: HTMLButtonElement;
  private seedApplyBtn!: HTMLButtonElement;
  private seedCancelBtn!: HTMLButtonElement;
  private toastEl!: HTMLElement;
  private toastTimer = 0;

  private lastSummary: RoundSummary | null = null;

  constructor(
    root: HTMLElement,
    actions: HudActions,
    initialSound: boolean,
    initialHaptics: boolean,
    initialLocale: Locale
  ) {
    this.root = root;
    this.actions = actions;
    this.soundEnabled = initialSound;
    this.hapticsEnabled = initialHaptics;
    this.locale = initialLocale;

    this.root.innerHTML = this.buildMarkup();

    this.canvas = this.root.querySelector<HTMLCanvasElement>('#game-canvas')!;
    this.stageEl = this.root.querySelector<HTMLElement>('#stage-wrap')!;

    this.cacheControls();
    this.bindControls();
    this.setLocale(initialLocale);
    this.setSoundState(initialSound);
    this.setHapticsState(initialHaptics);
  }

  public setLocale(locale: Locale): void {
    this.locale = locale;
    const t = getStrings(locale);

    document.documentElement.lang = t.htmlLang;
    document.title = t.pageTitle;

    this.brandTitleEl.textContent = t.brandTitle;
    this.langBtn.textContent = t.langSwitchLabel;
    this.langBtn.title = t.langSwitchAria;
    this.langBtn.setAttribute('aria-label', t.langSwitchAria);

    this.materialGroupEl.setAttribute('aria-label', t.materialsAria);
    for (const [id, btn] of this.materialButtons.entries()) {
      const labelSpan = btn.querySelector<HTMLElement>('.mat-label');
      if (labelSpan) {
        labelSpan.textContent = t.materialNames[id].short;
      }
      btn.title = t.materialNames[id].name;
    }

    this.modeBarEl.setAttribute('aria-label', t.modeAria);
    this.modeButtons.get('blitz')!.textContent = t.modes.blitz;
    this.modeButtons.get('zen')!.textContent = t.modes.zen;
    this.modeButtons.get('challenge')!.textContent = t.modes.challenge;

    this.canvas.setAttribute('aria-label', t.canvasAria);
    this.restartBtn.title = t.restartTitle;
    this.restartBtn.setAttribute('aria-label', t.restartAria);

    this.zenRefillBtn.textContent = t.hud.zenRefill;
    this.seedCaptionEl.textContent = t.challenge.caption;
    this.seedEditBtn.textContent = t.challenge.changeBtn;
    this.seedShareBtn.textContent = t.challenge.shareBtn;

    this.seedSheetEl.setAttribute('aria-label', t.challenge.modalAria);
    this.seedTitleEl.textContent = t.challenge.modalTitle;
    this.seedDescEl.textContent = t.challenge.modalDesc;
    this.seedInputEl.placeholder = t.challenge.placeholder;
    this.seedDailyBtn.textContent = t.challenge.todayBtn;
    this.seedRandomBtn.textContent = t.challenge.randomBtn;
    this.seedApplyBtn.textContent = t.challenge.applyBtn;
    this.seedCancelBtn.textContent = t.challenge.cancelBtn;

    this.summaryContentEl.setAttribute('aria-label', t.summary.dialogAria);

    // Refresh toggle tooltips and open summary sheet if visible
    this.setSoundState(this.soundEnabled);
    this.setHapticsState(this.hapticsEnabled);
    if (!this.summaryOverlayEl.hidden && this.lastSummary) {
      this.showSummary(this.lastSummary);
    }
  }

  public applyMaterialTheme(material: MaterialId): void {
    const palette = MATERIALS[material];
    const style = document.documentElement.style;
    style.setProperty('--bg', palette.pageBg);
    style.setProperty('--surface', palette.surfaceBg);
    style.setProperty('--border', palette.surfaceBorder);
    style.setProperty('--ink', palette.inkPrimary);
    style.setProperty('--ink-muted', palette.inkSecondary);
    style.setProperty('--accent', palette.accent);
    style.setProperty('--fever-start', palette.feverStart);
    style.setProperty('--fever-end', palette.feverEnd);
    document.documentElement.dataset.theme = palette.isDark ? 'dark' : 'light';

    for (const [id, btn] of this.materialButtons.entries()) {
      const active = id === material;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  public setSoundState(enabled: boolean): void {
    this.soundEnabled = enabled;
    const t = getStrings(this.locale);
    this.soundBtn.classList.toggle('is-off', !enabled);
    this.soundBtn.setAttribute('aria-pressed', String(enabled));
    this.soundBtn.setAttribute('aria-label', t.soundAria);
    this.soundBtn.title = enabled ? t.soundOnTitle : t.soundOffTitle;
    this.soundBtn.innerHTML = enabled ? ICON_SOUND_ON : ICON_SOUND_OFF;
  }

  public setHapticsState(enabled: boolean): void {
    this.hapticsEnabled = enabled;
    const t = getStrings(this.locale);
    this.hapticsBtn.classList.toggle('is-off', !enabled);
    this.hapticsBtn.setAttribute('aria-pressed', String(enabled));
    this.hapticsBtn.setAttribute('aria-label', t.hapticsAria);
    this.hapticsBtn.title = enabled ? t.hapticsOnTitle : t.hapticsOffTitle;
    this.hapticsBtn.innerHTML = enabled ? ICON_HAPTIC_ON : ICON_HAPTIC_OFF;
  }

  public update(snapshot: HudSnapshot): void {
    const t = getStrings(this.locale);

    for (const [mode, btn] of this.modeButtons.entries()) {
      const active = mode === snapshot.mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }

    const isZen = snapshot.mode === 'zen';
    const isChallenge = snapshot.mode === 'challenge';

    this.challengeBarEl.hidden = !isChallenge;
    if (isChallenge) {
      this.seedBadgeEl.textContent = snapshot.seedCode;
    }

    this.zenRefillBtn.hidden = !isZen;
    this.comboEl.hidden = isZen && snapshot.combo < 3;

    if (isZen) {
      this.timerEl.textContent = t.hud.zenPopped(snapshot.poppedCount);
      this.timerEl.classList.remove('is-urgent');
      this.scoreEl.textContent = snapshot.zenTotalPopped.toLocaleString();
      this.subStatEl.textContent = t.hud.zenTotalLabel;
      this.statusHintEl.textContent =
        snapshot.material === 'squish' ? t.hud.hintZenSquish : t.hud.hintZenDefault;
    } else {
      const sec = (snapshot.timeLeftMs / 1000).toFixed(1);
      this.timerEl.textContent = `${sec}s`;
      this.timerEl.classList.toggle('is-urgent', snapshot.phase === 'playing' && snapshot.timeLeftMs <= 8000);
      this.scoreEl.textContent = snapshot.score.toLocaleString();
      this.subStatEl.textContent = t.hud.bestScore(snapshot.bestScore.toLocaleString());
      if (snapshot.phase === 'ready') {
        this.statusHintEl.textContent =
          snapshot.material === 'squish' ? t.hud.hintReadySquish : t.hud.hintReadyDefault;
      } else if (snapshot.feverActive) {
        this.statusHintEl.textContent = t.hud.hintFever((snapshot.feverTimeLeftMs / 1000).toFixed(1));
      } else {
        this.statusHintEl.textContent =
          snapshot.material === 'squish' ? t.hud.hintPlayingSquish : t.hud.hintPlayingDefault;
      }
    }

    if (snapshot.combo >= 2) {
      this.comboEl.textContent = t.hud.comboLit(snapshot.combo);
      this.comboEl.classList.add('is-lit');
    } else {
      this.comboEl.textContent = t.hud.comboIdle;
      this.comboEl.classList.remove('is-lit');
    }

    const pct = Math.max(0, Math.min(100, snapshot.feverProgress));
    this.feverFillEl.style.width = `${pct.toFixed(1)}%`;
    this.feverFillEl.classList.toggle('is-fever', snapshot.feverActive);
    this.feverLabelEl.textContent = snapshot.feverActive ? t.hud.feverActiveLabel : t.hud.feverLabel;
    this.feverLabelEl.classList.toggle('is-fever', snapshot.feverActive);
  }

  public showSummary(summary: RoundSummary): void {
    this.lastSummary = summary;
    const t = getStrings(this.locale);
    const materialName = t.materialNames[summary.material].name;
    const modeLabel =
      summary.mode === 'challenge' ? t.summary.challengeTag(summary.seedCode) : t.summary.blitzTag;

    this.summaryContentEl.innerHTML = `
      <div class="sheet-top">
        <span class="sheet-tag">${modeLabel}</span>
        ${summary.isNewBest ? `<span class="sheet-badge">${t.summary.newBest}</span>` : ''}
      </div>
      <div class="sheet-score">${summary.score.toLocaleString()}</div>
      <p class="sheet-sub">${t.summary.subtitle(materialName, summary.bestScore.toLocaleString())}</p>
      <div class="sheet-metrics">
        <div class="metric-cell">
          <strong>${summary.poppedCount}</strong>
          <span>${t.summary.poppedLabel}</span>
        </div>
        <div class="metric-cell">
          <strong>×${summary.bestCombo}</strong>
          <span>${t.summary.bestComboLabel}</span>
        </div>
        <div class="metric-cell">
          <strong>${summary.feverCount}</strong>
          <span>${t.summary.feverCountLabel}</span>
        </div>
      </div>
      <div class="sheet-actions">
        <button type="button" class="btn-primary" data-action="replay">${t.summary.replayBtn}</button>
        <button type="button" class="btn-secondary" data-action="share">${t.summary.shareBtn}</button>
      </div>
    `;

    this.summaryOverlayEl.hidden = false;
  }

  public hideSummary(): void {
    this.summaryOverlayEl.hidden = true;
  }

  public openSeedModal(currentSeed: string): void {
    this.seedInputEl.value = currentSeed;
    this.seedModalEl.hidden = false;
    window.setTimeout(() => {
      this.seedInputEl.focus();
      this.seedInputEl.select();
    }, 40);
  }

  public closeSeedModal(): void {
    this.seedModalEl.hidden = true;
  }

  public showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
    }, 2200);
  }

  private buildMarkup(): string {
    const materialButtonsHtml = MATERIAL_LIST.map((id) => {
      const m = MATERIALS[id];
      return `
        <button type="button" class="mat-pill" data-material="${id}" aria-pressed="false">
          <span class="mat-dot" style="background:${m.podColors[0]}"></span>
          <span class="mat-label">${m.shortName}</span>
        </button>
      `;
    }).join('');

    return `
      <div class="shell">
        <header class="header-stack">
          <div class="topbar">
            <div class="brand-mark">
              <img class="brand-icon" src="./icon-192.png" alt="" width="24" height="24" />
              <span class="brand-title" id="brand-title">脆爆！</span>
            </div>
            <div class="utility-group">
              <button type="button" class="icon-btn lang-btn" id="btn-lang">EN</button>
              <button type="button" class="icon-btn" id="btn-sound"></button>
              <button type="button" class="icon-btn" id="btn-haptics"></button>
              <button type="button" class="icon-btn" id="btn-restart">${ICON_RESTART}</button>
            </div>
          </div>

          <div class="material-group" id="material-group" role="group">
            ${materialButtonsHtml}
          </div>
        </header>

        <section class="hud-panel" aria-live="polite">
          <div class="hud-row">
            <div class="hud-left">
              <div class="hud-timer" id="hud-timer">45.0s</div>
            </div>
            <div class="hud-center">
              <div class="hud-score" id="hud-score">0</div>
              <div class="hud-sub" id="hud-sub"></div>
            </div>
            <div class="hud-right">
              <div class="combo-chip" id="hud-combo"></div>
              <button type="button" class="zen-refill-btn" id="btn-zen-refill" hidden></button>
            </div>
          </div>

          <div class="hud-hint" id="hud-hint"></div>

          <div class="fever-bar-row">
            <span class="fever-label" id="fever-label"></span>
            <div class="fever-track">
              <div class="fever-fill" id="fever-fill"></div>
            </div>
          </div>

          <div class="challenge-bar" id="challenge-bar" hidden>
            <div class="seed-info">
              <span class="seed-caption" id="seed-caption"></span>
              <strong class="seed-code" id="seed-code-badge">DAY-1202</strong>
            </div>
            <div class="seed-actions">
              <button type="button" class="chip-btn" id="btn-seed-edit"></button>
              <button type="button" class="chip-btn chip-accent" id="btn-seed-share"></button>
            </div>
          </div>
        </section>

        <main class="stage-wrap" id="stage-wrap">
          <canvas id="game-canvas"></canvas>
        </main>

        <nav class="mode-bar" id="mode-bar" role="tablist">
          <button type="button" class="mode-tab" role="tab" data-mode="blitz"></button>
          <button type="button" class="mode-tab" role="tab" data-mode="zen"></button>
          <button type="button" class="mode-tab" role="tab" data-mode="challenge"></button>
        </nav>

        <div class="overlay" id="summary-overlay" hidden>
          <div class="sheet" id="summary-content" role="dialog" aria-modal="true"></div>
        </div>

        <div class="overlay" id="seed-modal" hidden>
          <div class="sheet seed-sheet" id="seed-sheet" role="dialog" aria-modal="true">
            <h2 class="seed-title" id="seed-title"></h2>
            <p class="seed-desc" id="seed-desc"></p>
            <form id="seed-form" class="seed-form">
              <input
                type="text"
                id="seed-input"
                class="seed-input"
                maxlength="14"
                autocomplete="off"
                autocapitalize="characters"
                spellcheck="false"
              />
              <div class="seed-presets">
                <button type="button" class="chip-btn" id="btn-seed-daily"></button>
                <button type="button" class="chip-btn" id="btn-seed-random"></button>
              </div>
              <div class="sheet-actions">
                <button type="submit" class="btn-primary" id="btn-seed-apply"></button>
                <button type="button" class="btn-secondary" id="btn-seed-cancel"></button>
              </div>
            </form>
          </div>
        </div>

        <div class="toast" id="toast" role="status" aria-live="polite"></div>
      </div>
    `;
  }

  private cacheControls(): void {
    this.brandTitleEl = this.root.querySelector('#brand-title')!;
    this.materialGroupEl = this.root.querySelector('#material-group')!;
    this.modeBarEl = this.root.querySelector('#mode-bar')!;

    this.root.querySelectorAll<HTMLButtonElement>('[data-material]').forEach((btn) => {
      const id = btn.dataset.material as MaterialId;
      this.materialButtons.set(id, btn);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      const mode = btn.dataset.mode as GameMode;
      this.modeButtons.set(mode, btn);
    });

    this.langBtn = this.root.querySelector('#btn-lang')!;
    this.soundBtn = this.root.querySelector('#btn-sound')!;
    this.hapticsBtn = this.root.querySelector('#btn-haptics')!;
    this.restartBtn = this.root.querySelector('#btn-restart')!;
    this.timerEl = this.root.querySelector('#hud-timer')!;
    this.scoreEl = this.root.querySelector('#hud-score')!;
    this.subStatEl = this.root.querySelector('#hud-sub')!;
    this.comboEl = this.root.querySelector('#hud-combo')!;
    this.zenRefillBtn = this.root.querySelector('#btn-zen-refill')!;
    this.statusHintEl = this.root.querySelector('#hud-hint')!;
    this.feverFillEl = this.root.querySelector('#fever-fill')!;
    this.feverLabelEl = this.root.querySelector('#fever-label')!;
    this.challengeBarEl = this.root.querySelector('#challenge-bar')!;
    this.seedCaptionEl = this.root.querySelector('#seed-caption')!;
    this.seedBadgeEl = this.root.querySelector('#seed-code-badge')!;
    this.seedEditBtn = this.root.querySelector('#btn-seed-edit')!;
    this.seedShareBtn = this.root.querySelector('#btn-seed-share')!;
    this.summaryOverlayEl = this.root.querySelector('#summary-overlay')!;
    this.summaryContentEl = this.root.querySelector('#summary-content')!;
    this.seedModalEl = this.root.querySelector('#seed-modal')!;
    this.seedSheetEl = this.root.querySelector('#seed-sheet')!;
    this.seedTitleEl = this.root.querySelector('#seed-title')!;
    this.seedDescEl = this.root.querySelector('#seed-desc')!;
    this.seedInputEl = this.root.querySelector('#seed-input')!;
    this.seedDailyBtn = this.root.querySelector('#btn-seed-daily')!;
    this.seedRandomBtn = this.root.querySelector('#btn-seed-random')!;
    this.seedApplyBtn = this.root.querySelector('#btn-seed-apply')!;
    this.seedCancelBtn = this.root.querySelector('#btn-seed-cancel')!;
    this.toastEl = this.root.querySelector('#toast')!;
  }

  private bindControls(): void {
    for (const [id, btn] of this.materialButtons.entries()) {
      btn.addEventListener('click', () => this.actions.onSelectMaterial(id));
    }

    for (const [mode, btn] of this.modeButtons.entries()) {
      btn.addEventListener('click', () => this.actions.onSelectMode(mode));
    }

    this.langBtn.addEventListener('click', () => this.actions.onToggleLocale());
    this.soundBtn.addEventListener('click', () => this.actions.onToggleSound());
    this.hapticsBtn.addEventListener('click', () => this.actions.onToggleHaptics());

    this.restartBtn.addEventListener('click', () => {
      this.hideSummary();
      this.actions.onRestart();
    });

    this.zenRefillBtn.addEventListener('click', () => this.actions.onRefillZen());

    this.seedEditBtn.addEventListener('click', () => {
      this.openSeedModal(this.seedBadgeEl.textContent || getDailySeedCode());
    });

    this.seedShareBtn.addEventListener('click', () => {
      void this.actions.onShareChallenge();
    });

    this.summaryContentEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'replay') {
        this.hideSummary();
        this.actions.onRestart();
      } else if (btn.dataset.action === 'share') {
        void this.actions.onShareChallenge(this.lastSummary ?? undefined);
      }
    });

    this.summaryOverlayEl.addEventListener('click', (e) => {
      if (e.target === this.summaryOverlayEl) {
        this.hideSummary();
      }
    });

    this.seedDailyBtn.addEventListener('click', () => {
      this.seedInputEl.value = getDailySeedCode();
    });

    this.seedRandomBtn.addEventListener('click', () => {
      this.seedInputEl.value = generateRandomSeedCode();
    });

    this.seedCancelBtn.addEventListener('click', () => {
      this.closeSeedModal();
    });

    this.seedModalEl.addEventListener('click', (e) => {
      if (e.target === this.seedModalEl) {
        this.closeSeedModal();
      }
    });

    this.root.querySelector<HTMLFormElement>('#seed-form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      const normalized = normalizeSeedCode(this.seedInputEl.value);
      this.closeSeedModal();
      this.hideSummary();
      this.actions.onApplySeed(normalized);
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeSeedModal();
        this.hideSummary();
      }
    });
  }
}

const ICON_SOUND_ON = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;

const ICON_SOUND_OFF = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;

const ICON_HAPTIC_ON = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="4" width="10" height="16" rx="2"/><path d="M3 8v8"/><path d="M21 8v8"/></svg>`;

const ICON_HAPTIC_OFF = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="4" width="10" height="16" rx="2"/><line x1="3" y1="3" x2="21" y2="21"/></svg>`;

const ICON_RESTART = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`;
