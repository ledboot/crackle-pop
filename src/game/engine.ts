import { getStrings } from '../i18n/locale';
import { MATERIALS } from './materials';
import { createSeededRng, getDailySeedCode, normalizeSeedCode } from './rng';
import type {
  BeamFlash,
  FeedbackEvent,
  FloatingText,
  GameMode,
  HudSnapshot,
  Locale,
  MaterialId,
  Particle,
  ParticleShape,
  Pod,
  PodKind,
  RoundPhase,
  RoundSummary,
  ScheduledPop,
  Shockwave
} from './types';

export const GRID_COLS = 6;
export const GRID_ROWS = 7;
export const TOTAL_PODS = GRID_COLS * GRID_ROWS;

export const BLITZ_DURATION_MS = 45_000;
export const FEVER_DURATION_MS = 6_000;
export const COMBO_DECAY_MS = 1_650;

export interface EngineCallbacks {
  onFeedback?: (event: FeedbackEvent) => void;
  onRoundFinished?: (summary: RoundSummary) => void;
}

/**
 * Pure simulation & physics game engine with zero DOM dependencies.
 * All visual particles/shockwaves live in normalized grid coordinates [0..COLS, 0..ROWS].
 */
export class CrackleEngine {
  public readonly cols = GRID_COLS;
  public readonly rows = GRID_ROWS;
  public pods: Pod[] = [];
  public particles: Particle[] = [];
  public shockwaves: Shockwave[] = [];
  public beams: BeamFlash[] = [];
  public floatingTexts: FloatingText[] = [];
  public shakeIntensity = 0;

  private mode: GameMode = 'blitz';
  private phase: RoundPhase = 'ready';
  private material: MaterialId = 'bubble';
  private locale: Locale = 'zh';
  private seedCode: string = getDailySeedCode();
  private rng: () => number = createSeededRng(this.seedCode);

  private score = 0;
  private bestScore = 0;
  private combo = 0;
  private bestCombo = 0;
  private comboTimerMs = 0;
  private poppedCount = 0;
  private zenTotalPopped = 0;

  private timeLeftMs = BLITZ_DURATION_MS;
  private elapsedMs = 0;
  private spawnAccumulatorMs = 0;

  private feverProgress = 0;
  private feverActive = false;
  private feverTimeLeftMs = 0;
  private feverCount = 0;
  private feverPopsSinceBurst = 0;

  private scheduledPops: ScheduledPop[] = [];
  private zenAutoRefillTimerMs = -1;
  private callbacks: EngineCallbacks;

  constructor(callbacks: EngineCallbacks = {}) {
    this.callbacks = callbacks;
    this.initPods();
    this.resetRound('blitz', this.seedCode, 0);
  }

  public setCallbacks(callbacks: EngineCallbacks): void {
    this.callbacks = callbacks;
  }

  public setMaterial(material: MaterialId): void {
    this.material = material;
    for (const pod of this.pods) {
      pod.isPressed = false;
      pod.pressure = 0;
      if (material === 'squish' && pod.state === 'inflated') {
        // Give the whole tray a lively silicone wobble when switching into squish material
        pod.jiggleVel = 5.2 + (pod.row + pod.col) * 0.25;
        pod.squeezeVel = 2.4;
      }
    }
  }

  public getMaterial(): MaterialId {
    return this.material;
  }

  public setLocale(locale: Locale): void {
    this.locale = locale;
  }

  public getLocale(): Locale {
    return this.locale;
  }

  public setZenTotalPopped(total: number): void {
    this.zenTotalPopped = Math.max(0, Math.floor(total));
  }

  public getZenTotalPopped(): number {
    return this.zenTotalPopped;
  }

  public getMode(): GameMode {
    return this.mode;
  }

  public getPhase(): RoundPhase {
    return this.phase;
  }

  public getSeedCode(): string {
    return this.seedCode;
  }

  public resetRound(mode: GameMode, seedCode?: string, bestScore = 0): void {
    this.mode = mode;
    this.bestScore = Math.max(0, Math.floor(bestScore));
    this.seedCode =
      mode === 'challenge'
        ? normalizeSeedCode(seedCode || getDailySeedCode())
        : seedCode
          ? normalizeSeedCode(seedCode)
          : `RUN-${Math.floor(Math.random() * 999999)}`;

    this.rng = createSeededRng(this.seedCode);

    this.phase = mode === 'zen' ? 'playing' : 'ready';
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.comboTimerMs = 0;
    this.poppedCount = 0;
    this.timeLeftMs = BLITZ_DURATION_MS;
    this.elapsedMs = 0;
    this.spawnAccumulatorMs = 0;
    this.feverProgress = 0;
    this.feverActive = false;
    this.feverTimeLeftMs = 0;
    this.feverCount = 0;
    this.feverPopsSinceBurst = 0;
    this.scheduledPops = [];
    this.zenAutoRefillTimerMs = -1;

    this.particles = [];
    this.shockwaves = [];
    this.beams = [];
    this.floatingTexts = [];
    this.shakeIntensity = 0;

    for (const pod of this.pods) {
      pod.state = 'flat';
      pod.kind = 'normal';
      pod.elevation = 0;
      pod.elevationVel = 0;
      pod.scale = 1;
      pod.scaleVel = 0;
      pod.flash = 0;
      pod.deformX = 0;
      pod.deformY = 0;
      pod.deformVx = 0;
      pod.deformVy = 0;
      pod.squeeze = 0;
      pod.squeezeVel = 0;
      pod.squeezeAngle = 0;
      pod.jiggle = 0;
      pod.jiggleVel = 0;
      pod.pressure = 0;
      pod.isPressed = false;
    }

    if (mode === 'zen') {
      this.refillFullSheet(false);
    } else {
      this.seedOpeningBoard();
    }
  }

  /**
   * Refills all 42 pods in a wave (Zen sheet-flip satisfaction!).
   */
  public refillFullSheet(emitSound = true): void {
    let inflated = 0;
    // Generate cohesive 2-4 pod color pockets across the full sheet so domino chains feel natural
    const assigned = new Set<number>();
    for (let i = 0; i < TOTAL_PODS; i++) {
      if (assigned.has(i)) continue;
      const color = this.nextInt(4);
      const clusterSize = 2 + this.nextInt(3);
      const queue = [i];
      let picked = 0;
      while (queue.length > 0 && picked < clusterSize) {
        const current = queue.shift()!;
        if (assigned.has(current)) continue;
        assigned.add(current);
        picked++;
        const pod = this.pods[current];
        const kind = this.rollZenKind();
        this.inflatePod(pod, color, kind, true);
        // Stagger initial spring bounce diagonally for wave feel
        pod.elevation = Math.max(0, 0.35 - (pod.row + pod.col) * 0.03);
        pod.elevationVel = 7.5;
        inflated++;

        for (const nb of this.getOrthogonalNeighbors(current)) {
          if (!assigned.has(nb) && this.rng() < 0.65) {
            queue.push(nb);
          }
        }
      }
    }

    this.zenAutoRefillTimerMs = -1;
    if (emitSound && inflated > 0) {
      this.emit({ type: 'refill', count: inflated });
    }
  }

  /**
   * Triggers a player interaction at a specific pod index (from swipe or keyboard).
   * Returns true if the pod was popped.
   */
  public interactPod(index: number, pushVx = 0, pushVy = 0): boolean {
    if (index < 0 || index >= TOTAL_PODS) return false;
    if (this.phase === 'finished') return false;

    const pod = this.pods[index];
    if (pod.state !== 'inflated') {
      // Gentle tactile depression wobble on already-flat pods so touching never feels "dead"
      pod.scaleVel = -1.6;
      if (this.material === 'squish') {
        pod.deformVx += clamp(pushVx * 1.2, -4, 4);
        pod.deformVy += clamp(pushVy * 1.2, -4, 4);
        pod.jiggleVel = Math.min(8, pod.jiggleVel + 3.4);
        this.applyNeighborRipple(pod, 0.35);
      }
      return false;
    }

    if (this.phase === 'ready' && this.mode !== 'zen') {
      this.phase = 'playing';
    }

    if (this.material === 'squish' && (pushVx !== 0 || pushVy !== 0)) {
      pod.deformVx += clamp(pushVx * 1.4, -5, 5);
      pod.deformVy += clamp(pushVy * 1.4, -5, 5);
      pod.squeezeAngle = Math.atan2(pushVy, pushVx);
    }

    this.executePop(index, 0, 'direct');
    return true;
  }

  /**
   * Pointer-down handler with soft-body squish deformation support.
   * For non-squish materials this immediately pops; for 'squish' it starts live compression/kneading.
   */
  public pressPod(index: number, offsetX = 0, offsetY = 0): boolean {
    if (index < 0 || index >= TOTAL_PODS) return false;
    if (this.phase === 'finished') return false;

    if (this.material !== 'squish') {
      return this.interactPod(index);
    }

    const pod = this.pods[index];
    const ox = clamp(offsetX, -0.5, 0.5);
    const oy = clamp(offsetY, -0.5, 0.5);

    if (pod.state !== 'inflated') {
      pod.scaleVel = -2.2;
      pod.deformVx += ox * 6.5;
      pod.deformVy += oy * 6.5;
      pod.jiggleVel = Math.min(8, pod.jiggleVel + 4.4);
      this.applyNeighborRipple(pod, 0.45);
      this.emit({ type: 'squish', pressure: 0.18, podIndex: index });
      return false;
    }

    if (this.phase === 'ready' && this.mode !== 'zen') {
      this.phase = 'playing';
    }

    pod.isPressed = true;
    pod.pressure = Math.max(pod.pressure, 0.24);
    pod.deformX = clamp(ox * 0.55, -0.35, 0.35);
    pod.deformY = clamp(oy * 0.55, -0.35, 0.35);
    pod.squeezeAngle = Math.atan2(oy, ox || 0.001);
    pod.squeeze = Math.max(pod.squeeze, 0.26);
    pod.squeezeVel = 4.2;
    pod.jiggleVel = 5.4;
    this.applyNeighborRipple(pod, 0.55);
    this.emit({ type: 'squish', pressure: pod.pressure, podIndex: index });
    return false;
  }

  /**
   * Live kneading/stretching while a finger drags inside a pressed 'squish' pod.
   * Returns true if pressure reached the burst threshold and popped the bubble.
   */
  public kneadPod(
    index: number,
    offsetX: number,
    offsetY: number,
    dragVx = 0,
    dragVy = 0
  ): boolean {
    if (this.material !== 'squish' || this.phase === 'finished') return false;
    if (index < 0 || index >= TOTAL_PODS) return false;

    const pod = this.pods[index];
    if (pod.state !== 'inflated') {
      pod.deformVx += clamp(dragVx * 0.9, -4, 4);
      pod.deformVy += clamp(dragVy * 0.9, -4, 4);
      pod.jiggleVel = Math.min(7, pod.jiggleVel + 1.8);
      return false;
    }

    pod.isPressed = true;
    const ox = clamp(offsetX, -0.55, 0.55);
    const oy = clamp(offsetY, -0.55, 0.55);
    pod.deformX += (ox * 0.72 - pod.deformX) * 0.45;
    pod.deformY += (oy * 0.72 - pod.deformY) * 0.45;

    const speed = Math.hypot(dragVx, dragVy);
    if (speed > 0.02) {
      pod.squeezeAngle = Math.atan2(dragVy, dragVx);
    }

    pod.pressure = Math.min(1, pod.pressure + 0.045 + Math.min(0.18, speed * 0.14));
    pod.squeeze = Math.min(0.72, 0.28 + pod.pressure * 0.42);
    pod.jiggleVel = Math.min(9, pod.jiggleVel + 1.5 + speed * 1.2);
    this.applyNeighborRipple(pod, 0.28);

    if (pod.pressure >= 1) {
      pod.isPressed = false;
      this.executePop(index, 0, 'direct', 'squished');
      return true;
    }
    return false;
  }

  /**
   * Called on pointer release or when a swipe leaves a pressed 'squish' pod.
   * Snaps and bursts the compressed bubble immediately for responsive fast play.
   */
  public releasePod(index: number, swipeVx = 0, swipeVy = 0): boolean {
    if (index < 0 || index >= TOTAL_PODS) return false;
    const pod = this.pods[index];
    if (!pod.isPressed) return false;

    const builtPressure = pod.pressure;
    pod.isPressed = false;
    pod.pressure = 0;

    if (pod.state !== 'inflated' || this.phase === 'finished') {
      return false;
    }

    if (swipeVx !== 0 || swipeVy !== 0) {
      pod.deformVx += clamp(swipeVx * 1.5, -5, 5);
      pod.deformVy += clamp(swipeVy * 1.5, -5, 5);
      pod.squeezeAngle = Math.atan2(swipeVy, swipeVx);
    }

    this.executePop(index, 0, 'direct', builtPressure >= 0.65 ? 'squished' : undefined);
    return true;
  }

  /**
   * Multi-touch two-finger pinch compression in normalized grid coordinates [0..COLS, 0..ROWS].
   * Squeezes squishy pods between both fingers along the pinch axis until they bulge and pop!
   */
  public applyPinch(gridX: number, gridY: number, axisAngle: number, strength: number): number {
    if (this.material !== 'squish' || this.phase === 'finished') return 0;
    const clampedStrength = clamp(strength, 0.05, 0.8);
    let popped = 0;

    if (this.phase === 'ready' && this.mode !== 'zen') {
      this.phase = 'playing';
    }

    for (const pod of this.pods) {
      const cx = pod.col + 0.5;
      const cy = pod.row + 0.5;
      const dx = gridX - cx;
      const dy = gridY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.45) continue;

      const falloff = 1 - dist / 1.45;
      pod.deformVx += dx * clampedStrength * 14 * falloff;
      pod.deformVy += dy * clampedStrength * 14 * falloff;
      pod.squeezeAngle = axisAngle;
      pod.squeeze = Math.min(0.75, pod.squeeze + clampedStrength * 0.9 * falloff);
      pod.jiggleVel = Math.min(10, pod.jiggleVel + clampedStrength * 10 * falloff);

      if (pod.state === 'inflated') {
        pod.pressure = Math.min(1, pod.pressure + clampedStrength * 1.35 * falloff);
        if (pod.pressure >= 0.85) {
          pod.isPressed = false;
          pod.pressure = 0;
          this.executePop(pod.index, 0, 'direct', 'pinched');
          popped++;
        } else if (falloff > 0.45) {
          this.emit({ type: 'squish', pressure: pod.pressure, podIndex: pod.index });
        }
      }
    }

    return popped;
  }

  /**
   * Spacebar / quick burst action: pops a special pod if present, or largest cluster,
   * or refills sheet in Zen mode when nearly empty.
   */
  public triggerQuickBurst(): boolean {
    if (this.phase === 'finished') return false;

    const special = this.pods.find((p) => p.state === 'inflated' && (p.kind === 'cross' || p.kind === 'pulse'));
    if (special) {
      return this.interactPod(special.index);
    }

    const active = this.pods.filter((p) => p.state === 'inflated');
    if (active.length === 0) {
      if (this.mode === 'zen') {
        this.refillFullSheet(true);
        return true;
      }
      return false;
    }

    const pick = active[Math.floor(Math.random() * active.length)];
    return this.interactPod(pick.index);
  }

  /**
   * Advances physics, timers, scheduled chain pops, spawning director, and particles.
   */
  public step(dtMs: number): void {
    const dt = Math.min(50, Math.max(0, dtMs));
    const dtSec = dt / 1000;

    // 1. Update pod spring physics & soft-body deformation oscillators
    const autoBurstIndices: number[] = [];
    for (const pod of this.pods) {
      const targetElev = pod.state === 'inflated' ? (pod.isPressed ? 0.72 : 1) : 0;
      const stiffness = pod.state === 'inflated' ? 260 : 340;
      const damping = pod.state === 'inflated' ? 16 : 22;
      const force = (targetElev - pod.elevation) * stiffness;
      pod.elevationVel += (force - pod.elevationVel * damping) * dtSec;
      pod.elevation += pod.elevationVel * dtSec;
      if (pod.elevation < -0.08) pod.elevation = -0.08;
      if (pod.elevation > 1.2) pod.elevation = 1.2;

      const targetScale = pod.isPressed ? 1.04 + pod.pressure * 0.14 : 1;
      const scaleForce = (targetScale - pod.scale) * 280;
      pod.scaleVel += (scaleForce - pod.scaleVel * 17) * dtSec;
      pod.scale += pod.scaleVel * dtSec;

      if (pod.isPressed && pod.state === 'inflated' && this.material === 'squish') {
        // Active hold-to-squish pressure ramp (bursts cleanly at ~225ms)
        pod.pressure = Math.min(1, pod.pressure + dtSec * 4.4);
        const targetSqueeze = 0.26 + pod.pressure * 0.44;
        pod.squeeze += (targetSqueeze - pod.squeeze) * Math.min(1, dtSec * 18);
        pod.jiggle = Math.min(1.1, pod.jiggle + dtSec * 1.4);
        if (pod.pressure >= 1 && this.phase !== 'finished') {
          autoBurstIndices.push(pod.index);
        }
      } else {
        // Underdamped 2D jelly spring-damper recovery
        const dFx = -pod.deformX * 195;
        const dFy = -pod.deformY * 195;
        pod.deformVx += (dFx - pod.deformVx * 10.5) * dtSec;
        pod.deformVy += (dFy - pod.deformVy * 10.5) * dtSec;
        pod.deformX = clamp(pod.deformX + pod.deformVx * dtSec, -0.55, 0.55);
        pod.deformY = clamp(pod.deformY + pod.deformVy * dtSec, -0.55, 0.55);

        const sqForce = -pod.squeeze * 220;
        pod.squeezeVel += (sqForce - pod.squeezeVel * 11.2) * dtSec;
        pod.squeeze = clamp(pod.squeeze + pod.squeezeVel * dtSec, -0.45, 0.78);

        const jForce = -pod.jiggle * 175;
        pod.jiggleVel += (jForce - pod.jiggleVel * 8.2) * dtSec;
        pod.jiggle = clamp(pod.jiggle + pod.jiggleVel * dtSec, -1.2, 1.2);

        if (pod.pressure > 0) {
          pod.pressure = Math.max(0, pod.pressure - dtSec * 5.2);
        }
      }

      if (pod.flash > 0) {
        pod.flash = Math.max(0, pod.flash - dtSec * 3.8);
      }
      pod.wobblePhase += dtSec * (this.material === 'squish' ? 6.4 : 3.2);
    }

    for (const idx of autoBurstIndices) {
      const pod = this.pods[idx];
      if (pod && pod.isPressed && pod.state === 'inflated') {
        pod.isPressed = false;
        pod.pressure = 0;
        this.executePop(idx, 0, 'direct', 'squished');
      }
    }

    // 2. Process staggered domino & shockwave pop queue
    if (this.scheduledPops.length > 0 && this.phase !== 'finished') {
      const due: ScheduledPop[] = [];
      const pending: ScheduledPop[] = [];
      for (const item of this.scheduledPops) {
        item.delayMs -= dt;
        if (item.delayMs <= 0) {
          due.push(item);
        } else {
          pending.push(item);
        }
      }
      this.scheduledPops = pending;

      for (const item of due) {
        const pod = this.pods[item.podIndex];
        if (pod && pod.state === 'inflated') {
          this.executePop(item.podIndex, item.chainDepth, item.sourceKind);
        }
      }
    }

    // 3. Combo decay
    if (this.combo > 0 && this.phase === 'playing') {
      this.comboTimerMs -= dt;
      if (this.comboTimerMs <= 0) {
        this.combo = 0;
        this.comboTimerMs = 0;
      }
    }

    // 4. Fever timer
    if (this.feverActive && this.phase === 'playing') {
      this.feverTimeLeftMs -= dt;
      this.feverProgress = Math.max(0, (this.feverTimeLeftMs / FEVER_DURATION_MS) * 100);
      if (this.feverTimeLeftMs <= 0) {
        this.feverActive = false;
        this.feverTimeLeftMs = 0;
        this.feverProgress = 0;
        this.emit({ type: 'fever_end' });
      }
    }

    // 5. Mode-specific clocks & spawning director
    if (this.phase === 'playing') {
      this.elapsedMs += dt;

      if (this.mode === 'zen') {
        const activeCount = this.countInflated();
        if (activeCount === 0 && this.scheduledPops.length === 0) {
          if (this.zenAutoRefillTimerMs < 0) {
            this.zenAutoRefillTimerMs = 340;
          } else {
            this.zenAutoRefillTimerMs -= dt;
            if (this.zenAutoRefillTimerMs <= 0) {
              this.refillFullSheet(true);
            }
          }
        }
      } else {
        this.timeLeftMs = Math.max(0, this.timeLeftMs - dt);
        this.updateSpawnDirector(dt);

        if (this.timeLeftMs <= 0) {
          this.finishRound();
        }
      }
    }

    // 6. Visual effects update (particles, shockwaves, beams, floating texts, micro-shake)
    this.updateVisualEffects(dtSec);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      mode: this.mode,
      phase: this.phase,
      material: this.material,
      score: this.score,
      bestScore: Math.max(this.bestScore, this.score),
      combo: this.combo,
      bestCombo: this.bestCombo,
      poppedCount: this.poppedCount,
      zenTotalPopped: this.zenTotalPopped,
      timeLeftMs: this.timeLeftMs,
      totalTimeMs: BLITZ_DURATION_MS,
      feverProgress: this.feverProgress,
      feverActive: this.feverActive,
      feverTimeLeftMs: this.feverTimeLeftMs,
      seedCode: this.seedCode
    };
  }

  public countInflated(): number {
    let count = 0;
    for (const pod of this.pods) {
      if (pod.state === 'inflated') count++;
    }
    return count;
  }

  private initPods(): void {
    this.pods = [];
    for (let i = 0; i < TOTAL_PODS; i++) {
      this.pods.push({
        index: i,
        row: Math.floor(i / GRID_COLS),
        col: i % GRID_COLS,
        state: 'flat',
        kind: 'normal',
        colorIndex: 0,
        elevation: 0,
        elevationVel: 0,
        scale: 1,
        scaleVel: 0,
        flash: 0,
        wobblePhase: (i * 0.45) % (Math.PI * 2),
        deformX: 0,
        deformY: 0,
        deformVx: 0,
        deformVy: 0,
        squeeze: 0,
        squeezeVel: 0,
        squeezeAngle: 0,
        jiggle: 0,
        jiggleVel: 0,
        pressure: 0,
        isPressed: false
      });
    }
  }

  private seedOpeningBoard(): void {
    // Spawn 6 cozy color clusters (~22 pods total) plus one inviting Pulse pod near center
    for (let c = 0; c < 6; c++) {
      this.spawnCluster(3 + this.nextInt(2), false);
    }

    const centerIndex = 3 * GRID_COLS + 2 + this.nextInt(2);
    const centerPod = this.pods[centerIndex];
    this.inflatePod(centerPod, this.nextInt(4), 'pulse', false);
  }

  private executePop(
    index: number,
    chainDepth: number,
    source: 'direct' | 'chain' | 'pulse' | 'cross',
    squishBonus?: 'squished' | 'pinched'
  ): void {
    const pod = this.pods[index];
    if (pod.state !== 'inflated') return;

    const prevKind = pod.kind;
    const prevColorIndex = pod.colorIndex;
    const palette = MATERIALS[this.material];
    const podColor =
      prevKind === 'golden' ? palette.goldenColor : palette.podColors[prevColorIndex];
    const podHighlight =
      prevKind === 'golden' ? palette.goldenHighlight : palette.podHighlights[prevColorIndex];

    // Instant physical collapse + crisp recoil
    pod.state = 'flat';
    pod.kind = 'normal';
    pod.isPressed = false;
    pod.pressure = 0;
    pod.elevationVel = -11;
    pod.scale = this.material === 'squish' ? 1.26 : 1.18;
    pod.scaleVel = -5.8;
    pod.flash = 1;

    if (this.material === 'squish') {
      pod.jiggleVel = 8.5;
      pod.squeezeVel = -6.5;
      this.applyNeighborRipple(pod, squishBonus ? 1.55 : 1.15);
    }

    // Update combo & score
    this.combo += 1;
    if (this.combo > this.bestCombo) {
      this.bestCombo = this.combo;
    }
    this.comboTimerMs = COMBO_DECAY_MS;
    this.poppedCount += 1;
    if (this.mode === 'zen') {
      this.zenTotalPopped += 1;
    }

    const comboMult = 1 + Math.min(4, Math.floor(this.combo / 5) * 0.5);
    const feverMult = this.feverActive || prevKind === 'golden' ? 2 : 1;
    const specialBonus = prevKind === 'pulse' ? 35 : prevKind === 'cross' ? 45 : 0;
    const squishExtra = squishBonus === 'pinched' ? 12 : squishBonus === 'squished' ? 6 : 0;
    const chainBonus = chainDepth > 0 ? chainDepth * 6 : 0;
    const points = Math.round((10 + chainBonus + specialBonus + squishExtra) * comboMult * feverMult);
    this.score += points;

    // Fever charge
    if (!this.feverActive) {
      const charge = 3.5 + (chainDepth > 0 ? 1.2 : 0) + (prevKind !== 'normal' ? 5 : 0);
      this.feverProgress = Math.min(100, this.feverProgress + charge);
      if (this.feverProgress >= 100) {
        this.activateFever();
      }
    } else {
      this.feverPopsSinceBurst += 1;
      if (this.feverPopsSinceBurst >= 7 && source === 'direct') {
        this.feverPopsSinceBurst = 0;
        this.spawnRadialShockwave(pod, palette.goldenColor, 1.85);
      }
    }

    // Visual debris & floating text
    const cx = pod.col + 0.5;
    const cy = pod.row + 0.5;
    this.spawnPopParticles(cx, cy, podColor, podHighlight, prevKind !== 'normal' ? 12 : 8);

    const callouts = getStrings(this.locale).callouts;
    if (prevKind === 'pulse') {
      this.spawnFloatingText(cx, cy, callouts.pulse, podColor, 1.18);
    } else if (prevKind === 'cross') {
      this.spawnFloatingText(cx, cy, callouts.cross, podColor, 1.22);
    } else if (squishBonus === 'pinched') {
      this.spawnFloatingText(cx, cy, callouts.pinched, podColor, 1.15);
    } else if (squishBonus === 'squished') {
      this.spawnFloatingText(cx, cy, callouts.squished, podColor, 1.08);
    } else if (chainDepth >= 2) {
      this.spawnFloatingText(cx, cy, `+${points}`, podColor, 1.05);
    } else if (source === 'direct' && this.mode !== 'zen') {
      this.spawnFloatingText(cx, cy, `+${points}`, podColor, 0.92);
    }

    // Emit acoustic + haptic event
    this.emit({
      type: 'pop',
      combo: this.combo,
      chainDepth,
      fever: this.feverActive || prevKind === 'golden',
      podIndex: index
    });

    // Trigger special pod abilities or same-color domino cascade
    if (prevKind === 'pulse') {
      this.triggerPulseExplosion(pod, podColor);
    } else if (prevKind === 'cross') {
      this.triggerCrossExplosion(pod, podColor);
    } else if (chainDepth < (prevKind === 'golden' ? 2 : 5)) {
      const neighbors = this.getOrthogonalNeighbors(index);
      for (const nbIdx of neighbors) {
        const nb = this.pods[nbIdx];
        const sameColor =
          nb.state === 'inflated' &&
          ((prevKind === 'golden' && nb.kind === 'golden') ||
            (prevKind === 'normal' && nb.kind === 'normal' && nb.colorIndex === prevColorIndex));
        if (sameColor && !this.isAlreadyScheduled(nbIdx)) {
          this.scheduledPops.push({
            delayMs: 44 + chainDepth * 6,
            podIndex: nbIdx,
            chainDepth: chainDepth + 1,
            sourceKind: 'chain'
          });
        }
      }
    }
  }

  private triggerPulseExplosion(origin: Pod, color: string): void {
    this.shakeIntensity = Math.min(10, this.shakeIntensity + 4.8);
    this.spawnRadialShockwave(origin, color, 2.35);
    this.emit({ type: 'pulse', combo: this.combo, podIndex: origin.index });

    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const r = origin.row + dr;
        const c = origin.col + dc;
        if (r < 0 || r >= GRID_ROWS || c < 0 || c >= GRID_COLS) continue;
        const nbIdx = r * GRID_COLS + c;
        const nb = this.pods[nbIdx];
        if (nb.state === 'inflated' && !this.isAlreadyScheduled(nbIdx)) {
          const dist = Math.hypot(dr, dc);
          this.scheduledPops.push({
            delayMs: Math.round(dist * 34),
            podIndex: nbIdx,
            chainDepth: 2,
            sourceKind: 'pulse'
          });
        }
      }
    }
  }

  private triggerCrossExplosion(origin: Pod, color: string): void {
    this.shakeIntensity = Math.min(12, this.shakeIntensity + 6.2);
    this.spawnRadialShockwave(origin, color, 2.8);
    this.beams.push(
      { orientation: 'row', gridIndex: origin.row, life: 0.28, maxLife: 0.28, color },
      { orientation: 'col', gridIndex: origin.col, life: 0.28, maxLife: 0.28, color }
    );
    this.emit({ type: 'cross', combo: this.combo, podIndex: origin.index });

    for (let c = 0; c < GRID_COLS; c++) {
      if (c === origin.col) continue;
      const idx = origin.row * GRID_COLS + c;
      if (this.pods[idx].state === 'inflated' && !this.isAlreadyScheduled(idx)) {
        this.scheduledPops.push({
          delayMs: Math.abs(c - origin.col) * 26,
          podIndex: idx,
          chainDepth: 2,
          sourceKind: 'cross'
        });
      }
    }
    for (let r = 0; r < GRID_ROWS; r++) {
      if (r === origin.row) continue;
      const idx = r * GRID_COLS + origin.col;
      if (this.pods[idx].state === 'inflated' && !this.isAlreadyScheduled(idx)) {
        this.scheduledPops.push({
          delayMs: Math.abs(r - origin.row) * 26,
          podIndex: idx,
          chainDepth: 2,
          sourceKind: 'cross'
        });
      }
    }
  }

  private activateFever(): void {
    this.feverActive = true;
    this.feverTimeLeftMs = FEVER_DURATION_MS;
    this.feverProgress = 100;
    this.feverCount += 1;
    this.feverPopsSinceBurst = 0;
    this.shakeIntensity = Math.min(10, this.shakeIntensity + 4.5);

    const palette = MATERIALS[this.material];
    this.shockwaves.push({
      x: GRID_COLS / 2,
      y: GRID_ROWS / 2,
      radius: 0.4,
      maxRadius: 5.5,
      life: 0.48,
      maxLife: 0.48,
      color: palette.goldenColor,
      lineWidth: 5
    });
    this.spawnFloatingText(
      GRID_COLS / 2,
      GRID_ROWS * 0.42,
      getStrings(this.locale).callouts.feverStart,
      palette.goldenColor,
      1.45
    );

    if (this.mode === 'zen') {
      // In Zen mode, gild remaining inflated pods so players can still clear the full sheet to 0
      for (const pod of this.pods) {
        if (pod.state === 'inflated' && pod.kind === 'normal') {
          pod.kind = 'golden';
          pod.scaleVel = 3.2;
        }
      }
    } else {
      // Rapidly inflate nearly the whole tray with gleaming golden pods for Blitz/Challenge rush
      for (const pod of this.pods) {
        if (pod.state === 'flat' && this.rng() < 0.88) {
          this.inflatePod(pod, this.nextInt(4), 'golden', true);
        } else if (pod.state === 'inflated' && pod.kind === 'normal') {
          pod.kind = 'golden';
          pod.scaleVel = 3.2;
        }
      }
    }

    this.emit({ type: 'fever_start' });
  }

  private updateSpawnDirector(dtMs: number): void {
    const progress = Math.min(1, this.elapsedMs / BLITZ_DURATION_MS);
    const activeCount = this.countInflated();

    const minFloor = this.feverActive ? 26 : progress > 0.7 ? 20 : progress > 0.35 ? 16 : 13;
    const targetCap = this.feverActive ? 38 : progress > 0.7 ? 32 : 26;
    const spawnInterval = this.feverActive ? 220 : progress > 0.7 ? 340 : progress > 0.35 ? 460 : 580;

    // Emergency instant refill if player wipes the board fast (keeps high-BPM flow!)
    if (activeCount < minFloor) {
      const clustersToAdd = this.feverActive ? 2 : 1;
      for (let i = 0; i < clustersToAdd; i++) {
        this.spawnCluster(this.feverActive ? 5 : 3 + this.nextInt(2), this.feverActive);
      }
      this.spawnAccumulatorMs = 0;
      return;
    }

    this.spawnAccumulatorMs += dtMs;
    if (this.spawnAccumulatorMs >= spawnInterval && activeCount < targetCap) {
      this.spawnAccumulatorMs = 0;
      this.spawnCluster(this.feverActive ? 4 : 2 + this.nextInt(3), this.feverActive);
    }
  }

  private spawnCluster(maxSize: number, goldenOnly: boolean): void {
    const flatIndices: number[] = [];
    for (const pod of this.pods) {
      if (pod.state === 'flat') flatIndices.push(pod.index);
    }
    if (flatIndices.length === 0) return;

    const startIdx = flatIndices[this.nextInt(flatIndices.length)];
    const color = this.nextInt(4);
    const queue = [startIdx];
    const visited = new Set<number>([startIdx]);
    let spawned = 0;

    const progress = Math.min(1, this.elapsedMs / BLITZ_DURATION_MS);

    while (queue.length > 0 && spawned < maxSize) {
      const idx = queue.shift()!;
      const pod = this.pods[idx];
      if (pod.state !== 'flat') continue;

      let kind: PodKind = goldenOnly ? 'golden' : 'normal';
      if (!goldenOnly && spawned === 0) {
        const roll = this.rng();
        const crossChance = progress > 0.45 ? 0.08 : 0.04;
        const pulseChance = progress > 0.45 ? 0.16 : 0.11;
        if (roll < crossChance) {
          kind = 'cross';
        } else if (roll < crossChance + pulseChance) {
          kind = 'pulse';
        }
      }

      this.inflatePod(pod, color, kind, true);
      spawned++;

      const neighbors = this.getOrthogonalNeighbors(idx);
      for (const nb of neighbors) {
        if (!visited.has(nb) && this.pods[nb].state === 'flat' && this.rng() < 0.72) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }
  }

  private inflatePod(pod: Pod, colorIndex: number, kind: PodKind, animated: boolean): void {
    pod.state = 'inflated';
    pod.colorIndex = colorIndex;
    pod.kind = kind;
    pod.isPressed = false;
    pod.pressure = 0;
    if (animated) {
      pod.elevation = 0.08;
      pod.elevationVel = 9.5;
      pod.scale = 0.78;
      pod.scaleVel = 5.2;
      if (this.material === 'squish') {
        pod.jiggleVel = 6.2;
        pod.squeezeVel = -3.4;
      }
    } else {
      pod.elevation = 1;
      pod.elevationVel = 0;
      pod.scale = 1;
      pod.scaleVel = 0;
    }
  }

  /**
   * Sends a radial soft-body jelly pressure wave from an origin pod to all pods within 2.3 cells.
   */
  private applyNeighborRipple(origin: Pod, strength: number): void {
    const maxDist = 2.35;
    for (const pod of this.pods) {
      if (pod.index === origin.index) continue;
      const dx = pod.col - origin.col;
      const dy = pod.row - origin.row;
      const dist = Math.hypot(dx, dy);
      if (dist <= 0 || dist > maxDist) continue;

      const falloff = Math.pow(1 - dist / maxDist, 1.35);
      const impulse = strength * falloff * 5.2;
      pod.deformVx += (dx / dist) * impulse;
      pod.deformVy += (dy / dist) * impulse;
      pod.squeezeAngle = Math.atan2(dy, dx);
      pod.squeezeVel += impulse * 0.78;
      pod.jiggleVel = Math.min(10, pod.jiggleVel + impulse * 1.4);
    }
  }

  private rollZenKind(): PodKind {
    const roll = this.rng();
    if (roll < 0.035) return 'cross';
    if (roll < 0.1) return 'pulse';
    return 'normal';
  }

  private finishRound(): void {
    if (this.phase === 'finished') return;
    this.phase = 'finished';
    this.scheduledPops = [];
    this.feverActive = false;

    const isNewBest = this.score > this.bestScore && this.score > 0;
    const finalBest = Math.max(this.bestScore, this.score);
    this.bestScore = finalBest;

    this.emit({
      type: 'round_end',
      score: this.score,
      bestCombo: this.bestCombo,
      poppedCount: this.poppedCount,
      isNewBest
    });

    this.callbacks.onRoundFinished?.({
      mode: this.mode,
      score: this.score,
      bestScore: finalBest,
      isNewBest,
      poppedCount: this.poppedCount,
      bestCombo: this.bestCombo,
      feverCount: this.feverCount,
      seedCode: this.seedCode,
      material: this.material
    });
  }

  private spawnPopParticles(
    gx: number,
    gy: number,
    color: string,
    highlight: string,
    count: number
  ): void {
    // Cap particle pool for rock-solid 60/120fps on mobile devices
    if (this.particles.length > 220) {
      this.particles.splice(0, this.particles.length - 180);
    }

    const shape: ParticleShape =
      this.material === 'bubble'
        ? 'bubble'
        : this.material === 'squish'
          ? 'droplet'
          : this.material === 'ice'
            ? 'shard'
            : this.material === 'mech'
              ? 'spark'
              : 'crumb';

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
      const speed =
        shape === 'bubble'
          ? 1.4 + Math.random() * 2.4
          : shape === 'droplet'
            ? 2.2 + Math.random() * 3.4
            : shape === 'spark'
              ? 2.2 + Math.random() * 3.1
              : 2.0 + Math.random() * 3.6;

      this.particles.push({
        x: gx + (Math.random() - 0.5) * 0.22,
        y: gy + (Math.random() - 0.5) * 0.22,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (shape === 'bubble' ? 1.2 : shape === 'droplet' ? 1.4 : 0.8),
        gravity:
          shape === 'bubble' ? -3.4 : shape === 'droplet' ? 6.8 : shape === 'spark' ? 0.6 : 9.2,
        drag: shape === 'bubble' ? 2.4 : shape === 'droplet' ? 1.8 : 1.5,
        size:
          shape === 'bubble'
            ? 0.08 + Math.random() * 0.11
            : shape === 'droplet'
              ? 0.1 + Math.random() * 0.12
              : 0.09 + Math.random() * 0.12,
        rotation: angle,
        vRot: shape === 'droplet' ? (Math.random() - 0.5) * 4 : (Math.random() - 0.5) * 11,
        life: shape === 'bubble' ? 0.48 : shape === 'droplet' ? 0.46 : 0.42,
        maxLife: shape === 'bubble' ? 0.48 : shape === 'droplet' ? 0.46 : 0.42,
        color,
        highlight,
        shape
      });
    }

    // Crisp pop expansion ring
    this.shockwaves.push({
      x: gx,
      y: gy,
      radius: 0.18,
      maxRadius: 0.72,
      life: 0.22,
      maxLife: 0.22,
      color,
      lineWidth: 2.5
    });
  }

  private spawnRadialShockwave(origin: Pod, color: string, maxRadius: number): void {
    this.shockwaves.push({
      x: origin.col + 0.5,
      y: origin.row + 0.5,
      radius: 0.2,
      maxRadius,
      life: 0.34,
      maxLife: 0.34,
      color,
      lineWidth: 4.5
    });
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string, scale: number): void {
    if (this.floatingTexts.length > 24) {
      this.floatingTexts.shift();
    }
    this.floatingTexts.push({
      x,
      y: y - 0.12,
      vy: -1.35,
      text,
      color,
      life: 0.62,
      maxLife: 0.62,
      scale
    });
  }

  private updateVisualEffects(dtSec: number): void {
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dtSec * 28);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dtSec;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dtSec;
      const damp = Math.max(0, 1 - p.drag * dtSec);
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.rotation += p.vRot * dtSec;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dtSec;
      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = 1 - s.life / s.maxLife;
      const eased = 1 - Math.pow(1 - t, 3);
      s.radius = 0.2 + (s.maxRadius - 0.2) * eased;
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dtSec;
      if (b.life <= 0) {
        this.beams.splice(i, 1);
      }
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.life -= dtSec;
      if (f.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      f.y += f.vy * dtSec;
      f.vy *= Math.max(0, 1 - 2.4 * dtSec);
    }
  }

  private getOrthogonalNeighbors(index: number): number[] {
    const r = Math.floor(index / GRID_COLS);
    const c = index % GRID_COLS;
    const result: number[] = [];
    if (r > 0) result.push((r - 1) * GRID_COLS + c);
    if (r < GRID_ROWS - 1) result.push((r + 1) * GRID_COLS + c);
    if (c > 0) result.push(r * GRID_COLS + (c - 1));
    if (c < GRID_COLS - 1) result.push(r * GRID_COLS + (c + 1));
    return result;
  }

  private isAlreadyScheduled(podIndex: number): boolean {
    return this.scheduledPops.some((item) => item.podIndex === podIndex);
  }

  private nextInt(maxExclusive: number): number {
    return Math.floor(this.rng() * maxExclusive);
  }

  private emit(event: FeedbackEvent): void {
    this.callbacks.onFeedback?.(event);
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
