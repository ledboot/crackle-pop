import type { MaterialId } from '../game/types';

// C-major pentatonic semitone offsets across two warm octaves for stress-free harmonic climbing
const PENTATONIC_SEMITONES = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];

/**
 * Pure Web Audio API procedural physical foley synthesizer.
 * Zero external audio files, zero latency, works offline across iOS, Android, and Web.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private enabled = true;
  private material: MaterialId = 'bubble';
  private unlocked = false;
  private lastSquishAt = 0;

  constructor(initialEnabled = true, initialMaterial: MaterialId = 'bubble') {
    this.enabled = initialEnabled;
    this.material = initialMaterial;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(enabled ? 0.85 : 0, this.ctx.currentTime, 0.015);
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setMaterial(material: MaterialId): void {
    this.material = material;
  }

  /**
   * Must be invoked inside a direct user pointer/key event to unlock iOS Safari & Chrome autoplay.
   */
  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? 0.85 : 0;

      // Subtle dynamics compressor so big 15-pod chain explosions sound punchy without clipping
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 14;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.12;

      this.masterGain.connect(compressor);
      compressor.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.unlocked && this.ctx) {
      // Silent 1-sample warm-up required by older iOS WebKit
      const buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.ctx.destination);
      src.start(0);
      this.unlocked = true;
    }
  }

  public playPop(combo: number, chainDepth: number, fever: boolean): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const stepIndex = Math.min(
      PENTATONIC_SEMITONES.length - 1,
      Math.max(0, Math.floor(combo / 2) + Math.min(4, chainDepth))
    );
    const semitone = PENTATONIC_SEMITONES[stepIndex] + (fever ? 5 : 0);
    const pitchMult = Math.pow(2, semitone / 12);
    const microJitter = 0.97 + Math.random() * 0.06;

    switch (this.material) {
      case 'bubble':
        this.synthBubblePop(now, pitchMult * microJitter, fever);
        break;
      case 'squish':
        this.synthSquishPop(now, pitchMult * microJitter, fever);
        break;
      case 'ice':
        this.synthIceShatter(now, pitchMult * microJitter, fever);
        break;
      case 'mech':
        this.synthMechKeycap(now, pitchMult * microJitter, fever);
        break;
      case 'ceramic':
        this.synthCeramicSnap(now, pitchMult * microJitter, fever);
        break;
    }
  }

  /**
   * Soft rubbery silicone compression/stretch foley played while pressing or kneading 'squish' bubbles.
   */
  public playSquish(pressure: number): void {
    if (!this.enabled) return;
    const perfNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (perfNow - this.lastSquishAt < 48) return;
    this.lastSquishAt = perfNow;

    this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const p = Math.max(0, Math.min(1, pressure));

    // Plump rubbery pitch bend ("bwoop")
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const base = 135 + p * 115;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.48, now + 0.042);
    osc.frequency.exponentialRampToValueAtTime(base * 0.92, now + 0.082);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14 + p * 0.08, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.088);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.092);

    // Subtle silicone membrane rub transient
    if (this.noiseBuffer) {
      const rub = this.ctx.createBufferSource();
      rub.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(680 + p * 620, now);
      bp.Q.value = 3.6;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.08, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
      rub.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.masterGain);
      rub.start(now);
      rub.stop(now + 0.04);
    }
  }

  public playShockwave(kind: 'pulse' | 'cross'): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;

    // Warm sub-bass thump
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(kind === 'cross' ? 148 : 118, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.19);
    subGain.gain.setValueAtTime(0.42, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.22);

    // Filtered air sweep burst
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 2.4;
      filter.frequency.setValueAtTime(kind === 'cross' ? 2800 : 1700, now);
      filter.frequency.exponentialRampToValueAtTime(520, now + 0.16);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.28, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.18);
    }
  }

  public playFeverStart(): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66]; // Cmaj9 sparkle
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.048;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  }

  public playRefillWave(): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    for (let i = 0; i < 6; i++) {
      const t = now + i * 0.028;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const base = 280 + i * 55;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.45, t + 0.045);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.06);
    }
  }

  public playRoundEnd(): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.065;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.46);
    });
  }

  private synthBubblePop(now: number, pitch: number, fever: boolean): void {
    if (!this.ctx || !this.masterGain) return;

    // 1. Air pocket resonant pitch-snap ("bloop-POP!")
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const startF = Math.min(720, 210 * Math.pow(pitch, 0.55));
    const peakF = Math.min(1800, startF * 2.55);
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(peakF, now + 0.026);
    osc.frequency.exponentialRampToValueAtTime(startF * 0.65, now + 0.058);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.068);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.072);

    // 2. Thin plastic membrane burst transient
    if (this.noiseBuffer) {
      const snap = this.ctx.createBufferSource();
      snap.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400 * Math.pow(pitch, 0.2), now);
      bp.Q.value = 1.9;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.24, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.014);

      snap.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.masterGain);
      snap.start(now);
      snap.stop(now + 0.018);
    }

    if (fever) {
      this.addSparkleHarmonic(now, 523.25 * pitch, 0.09);
    }
  }

  private synthSquishPop(now: number, pitch: number, fever: boolean): void {
    if (!this.ctx || !this.masterGain) return;

    // 1. Elastic wet-gelatin snap ("bwoing-PLOP!")
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const startF = Math.min(460, 155 * Math.pow(pitch, 0.45));
    const peakF = Math.min(1450, startF * 3.4);
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(peakF, now + 0.034);
    osc.frequency.exponentialRampToValueAtTime(startF * 0.85, now + 0.095);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.36, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.115);

    // 2. Soft hollow silicone bounce harmonic
    const bounce = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    bounce.type = 'triangle';
    bounce.frequency.setValueAtTime(startF * 2.1, now + 0.018);
    bounce.frequency.exponentialRampToValueAtTime(startF * 1.15, now + 0.08);
    bGain.gain.setValueAtTime(0.001, now + 0.018);
    bGain.gain.linearRampToValueAtTime(0.11, now + 0.026);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    bounce.connect(bGain);
    bGain.connect(this.masterGain);
    bounce.start(now + 0.018);
    bounce.stop(now + 0.095);

    // 3. Juicy gel snap transient
    if (this.noiseBuffer) {
      const snap = this.ctx.createBufferSource();
      snap.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450 * Math.pow(pitch, 0.2), now);
      bp.Q.value = 2.4;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.22, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
      snap.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.masterGain);
      snap.start(now);
      snap.stop(now + 0.026);
    }

    if (fever) {
      this.addSparkleHarmonic(now, 587.33 * pitch, 0.09);
    }
  }

  private synthIceShatter(now: number, pitch: number, fever: boolean): void {
    if (!this.ctx || !this.masterGain) return;

    // 1. Crystalline glass/ice inharmonic chimes
    const baseF = Math.min(2600, 980 * Math.pow(pitch, 0.65));
    const ratios = [1, 2.38, 3.92];
    ratios.forEach((ratio, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(Math.min(7200, baseF * ratio), now);
      const peak = idx === 0 ? 0.16 : idx === 1 ? 0.09 : 0.05;
      const decay = idx === 0 ? 0.11 : 0.065;
      gain.gain.setValueAtTime(peak, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + decay);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + decay + 0.01);
    });

    // 2. Crisp frost crunch noise burst
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3400, now);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.22, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.036);
    }

    if (fever) {
      this.addSparkleHarmonic(now, 1046.5 * Math.pow(pitch, 0.5), 0.08);
    }
  }

  private synthMechKeycap(now: number, pitch: number, fever: boolean): void {
    if (!this.ctx || !this.masterGain) return;

    // 1. Deep PBT keycap bottom-out "Thock"
    const body = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    body.type = 'triangle';
    const thockStart = 205 * (0.9 + Math.min(0.45, (pitch - 1) * 0.22));
    body.frequency.setValueAtTime(thockStart, now);
    body.frequency.exponentialRampToValueAtTime(68, now + 0.036);
    bodyGain.gain.setValueAtTime(0.36, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.044);
    body.connect(bodyGain);
    bodyGain.connect(this.masterGain);
    body.start(now);
    body.stop(now + 0.048);

    // 2. Tactile switch leaf click + upstroke tick
    if (this.noiseBuffer) {
      const click = this.ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3100 + Math.random() * 550, now);
      bp.Q.value = 3.2;
      const cGain = this.ctx.createGain();
      cGain.gain.setValueAtTime(0.28, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.008);
      click.connect(bp);
      bp.connect(cGain);
      cGain.connect(this.masterGain);
      click.start(now);
      click.stop(now + 0.012);

      // Soft keycap return tick 26ms later
      const up = this.ctx.createBufferSource();
      up.buffer = this.noiseBuffer;
      const upFilter = this.ctx.createBiquadFilter();
      upFilter.type = 'bandpass';
      upFilter.frequency.setValueAtTime(4200, now + 0.026);
      upFilter.Q.value = 2.5;
      const upGain = this.ctx.createGain();
      upGain.gain.setValueAtTime(0.001, now + 0.025);
      upGain.gain.linearRampToValueAtTime(0.1, now + 0.027);
      upGain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
      up.connect(upFilter);
      upFilter.connect(upGain);
      upGain.connect(this.masterGain);
      up.start(now + 0.025);
      up.stop(now + 0.04);
    }

    if (fever) {
      this.addSparkleHarmonic(now, 440 * pitch, 0.075);
    }
  }

  private synthCeramicSnap(now: number, pitch: number, fever: boolean): void {
    if (!this.ctx || !this.masterGain) return;

    // 1. Hollow glazed ceramic marimba-like clack
    const baseF = Math.min(1900, 460 * Math.pow(pitch, 0.72));
    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const oGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseF, now);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(baseF * 3.85, now);
    oGain.gain.setValueAtTime(0.09, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

    osc.connect(gain);
    gain.connect(this.masterGain);
    overtone.connect(oGain);
    oGain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.1);
    overtone.start(now);
    overtone.stop(now + 0.036);

    // 2. Crisp glaze crack transient
    if (this.noiseBuffer) {
      const snap = this.ctx.createBufferSource();
      snap.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2100, now);
      bp.Q.value = 1.6;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.24, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
      snap.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.masterGain);
      snap.start(now);
      snap.stop(now + 0.022);
    }

    if (fever) {
      this.addSparkleHarmonic(now, baseF * 2, 0.07);
    }
  }

  private addSparkleHarmonic(now: number, freq: number, amp: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.min(4800, freq), now);
    gain.gain.setValueAtTime(amp, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.25);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }
}
