import { CrackleEngine, GRID_COLS, GRID_ROWS } from './engine';
import { KEYBOARD_GRID_LABELS, MATERIALS } from './materials';
import type { SpriteManager } from './sprites';
import type { MaterialPalette, Pod, TrailPoint } from './types';

export interface BoardMetrics {
  canvasW: number;
  canvasH: number;
  trayX: number;
  trayY: number;
  trayW: number;
  trayH: number;
  gridX: number;
  gridY: number;
  cellSize: number;
  trayRadius: number;
}

export class CrackleRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private metrics: BoardMetrics = {
    canvasW: 360,
    canvasH: 480,
    trayX: 12,
    trayY: 12,
    trayW: 336,
    trayH: 456,
    gridX: 24,
    gridY: 24,
    cellSize: 52,
    trayRadius: 24
  };
  private reducedMotion = false;
  private showKeyHints = false;
  private sprites: SpriteManager | null;

  constructor(canvas: HTMLCanvasElement, sprites: SpriteManager | null = null) {
    this.canvas = canvas;
    this.sprites = sprites;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable');
    }
    this.ctx = ctx;

    if (typeof window !== 'undefined' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = mq.matches;
      mq.addEventListener?.('change', (e) => {
        this.reducedMotion = e.matches;
      });
      // Show crisp keyboard keycaps on pointer-fine desktop environments
      this.showKeyHints = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    }
  }

  public resize(cssWidth: number, cssHeight: number): void {
    const w = Math.max(240, Math.floor(cssWidth));
    const h = Math.max(280, Math.floor(cssHeight));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;

    const outerPad = Math.max(6, Math.min(14, Math.floor(Math.min(w, h) * 0.025)));
    const trayPad = Math.max(10, Math.min(18, Math.floor(Math.min(w, h) * 0.036)));
    const availW = w - outerPad * 2 - trayPad * 2;
    const availH = h - outerPad * 2 - trayPad * 2;

    const cellSize = Math.floor(Math.min(availW / GRID_COLS, availH / GRID_ROWS));
    const gridW = cellSize * GRID_COLS;
    const gridH = cellSize * GRID_ROWS;
    const trayW = gridW + trayPad * 2;
    const trayH = gridH + trayPad * 2;
    const trayX = Math.floor((w - trayW) / 2);
    const trayY = Math.floor((h - trayH) / 2);

    this.metrics = {
      canvasW: w,
      canvasH: h,
      trayX,
      trayY,
      trayW,
      trayH,
      gridX: trayX + trayPad,
      gridY: trayY + trayPad,
      cellSize,
      trayRadius: Math.max(18, Math.round(cellSize * 0.42))
    };
  }

  public getMetrics(): BoardMetrics {
    return this.metrics;
  }

  /**
   * Maps local canvas CSS pixel coordinates to a pod index (0..41), or -1 if outside the tray.
   */
  public hitTestLocal(localX: number, localY: number): number {
    const { gridX, gridY, cellSize } = this.metrics;
    const col = Math.floor((localX - gridX) / cellSize);
    const row = Math.floor((localY - gridY) / cellSize);
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) {
      return -1;
    }
    return row * GRID_COLS + col;
  }

  /**
   * Maps local canvas CSS pixel coordinates to continuous normalized grid coordinates [0..COLS, 0..ROWS].
   */
  public localToGrid(localX: number, localY: number): { gx: number; gy: number } {
    const { gridX, gridY, cellSize } = this.metrics;
    return {
      gx: (localX - gridX) / cellSize,
      gy: (localY - gridY) / cellSize
    };
  }

  /**
   * Returns normalized pointer offset [-0.5..0.5] relative to the center of a specific pod cell.
   */
  public podOffsetLocal(index: number, localX: number, localY: number): { ox: number; oy: number } {
    const { gridX, gridY, cellSize } = this.metrics;
    const col = index % GRID_COLS;
    const row = Math.floor(index / GRID_COLS);
    const cx = gridX + (col + 0.5) * cellSize;
    const cy = gridY + (row + 0.5) * cellSize;
    return {
      ox: (localX - cx) / cellSize,
      oy: (localY - cy) / cellSize
    };
  }

  /**
   * Traces every grid cell crossed between two pointer coordinates so high-speed swipes never skip pods.
   */
  public traceSegmentCells(x0: number, y0: number, x1: number, y1: number): number[] {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const stepSize = Math.max(6, this.metrics.cellSize * 0.25);
    const steps = Math.max(1, Math.ceil(dist / stepSize));
    const found: number[] = [];
    const seen = new Set<number>();

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const idx = this.hitTestLocal(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
      if (idx !== -1 && !seen.has(idx)) {
        seen.add(idx);
        found.push(idx);
      }
    }
    return found;
  }

  public render(engine: CrackleEngine, trails: Map<number, TrailPoint[]>, timeSec: number): void {
    const ctx = this.ctx;
    const m = this.metrics;
    const palette = MATERIALS[engine.getMaterial()];
    const hud = engine.getHudSnapshot();

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, m.canvasW, m.canvasH);

    // Subtle damped recoil kick on shockwaves
    if (!this.reducedMotion && engine.shakeIntensity > 0.1) {
      const mag = engine.shakeIntensity;
      const sx = (Math.random() - 0.5) * mag;
      const sy = (Math.random() - 0.5) * mag;
      ctx.translate(sx, sy);
    }

    // 1. Physical molded hardware tray
    this.drawTray(ctx, m, palette, hud.feverActive, timeSec);

    // 2. Cross-beam flashes inside tray
    this.drawBeams(ctx, engine, m);

    // 3. All 42 tactile pods
    for (const pod of engine.pods) {
      this.drawPod(ctx, pod, palette, m, timeSec);
    }

    // 4. Expanding concentric shockwaves
    for (const sw of engine.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth * alpha;
      ctx.beginPath();
      ctx.arc(
        m.gridX + sw.x * m.cellSize,
        m.gridY + sw.y * m.cellSize,
        sw.radius * m.cellSize,
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    }

    // 5. Multi-touch swipe trails
    this.drawTrails(ctx, trails, palette, hud.feverActive);

    // 6. Material-accurate particles
    this.drawParticles(ctx, engine, m);

    // 7. Crisp floating score / callout text
    this.drawFloatingTexts(ctx, engine, m, palette);

    ctx.restore();
  }

  private drawTray(
    ctx: CanvasRenderingContext2D,
    m: BoardMetrics,
    palette: MaterialPalette,
    feverActive: boolean,
    timeSec: number
  ): void {
    // Outer chassis bevel shadow
    ctx.save();
    ctx.shadowColor = palette.isDark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(20, 32, 48, 0.14)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    this.roundRect(ctx, m.trayX, m.trayY, m.trayW, m.trayH, m.trayRadius);
    ctx.fillStyle = palette.trayOuter;
    ctx.fill();
    ctx.restore();

    // Inner recessed tray bed
    const inset = 4;
    this.roundRect(
      ctx,
      m.trayX + inset,
      m.trayY + inset,
      m.trayW - inset * 2,
      m.trayH - inset * 2,
      Math.max(12, m.trayRadius - 3)
    );
    ctx.fillStyle = palette.trayInner;
    ctx.fill();

    // Top inner rim highlight for physical depth
    ctx.save();
    this.roundRect(
      ctx,
      m.trayX + inset + 0.5,
      m.trayY + inset + 0.5,
      m.trayW - inset * 2 - 1,
      m.trayH - inset * 2 - 1,
      Math.max(12, m.trayRadius - 3)
    );
    ctx.strokeStyle = palette.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // Fever edge pulse
    if (feverActive) {
      const pulse = 0.55 + Math.sin(timeSec * 12) * 0.25;
      ctx.save();
      const grad = ctx.createLinearGradient(m.trayX, m.trayY, m.trayX + m.trayW, m.trayY + m.trayH);
      grad.addColorStop(0, palette.feverStart);
      grad.addColorStop(1, palette.feverEnd);
      this.roundRect(ctx, m.trayX + 1.5, m.trayY + 1.5, m.trayW - 3, m.trayH - 3, m.trayRadius);
      ctx.strokeStyle = grad;
      ctx.globalAlpha = pulse;
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawPod(
    ctx: CanvasRenderingContext2D,
    pod: Pod,
    palette: MaterialPalette,
    m: BoardMetrics,
    timeSec: number
  ): void {
    const cx = m.gridX + (pod.col + 0.5) * m.cellSize;
    const cy = m.gridY + (pod.row + 0.5) * m.cellSize;
    const baseR = m.cellSize * 0.42;

    switch (palette.id) {
      case 'bubble':
        this.drawBubblePod(ctx, pod, palette, cx, cy, baseR, timeSec);
        break;
      case 'squish':
        this.drawSquishPod(ctx, pod, palette, cx, cy, baseR, timeSec);
        break;
      case 'ice':
        this.drawIcePod(ctx, pod, palette, cx, cy, baseR, timeSec);
        break;
      case 'mech':
        this.drawMechPod(ctx, pod, palette, cx, cy, m.cellSize, timeSec);
        break;
      case 'ceramic':
        this.drawCeramicPod(ctx, pod, palette, cx, cy, baseR, timeSec);
        break;
    }
  }

  private drawBubblePod(
    ctx: CanvasRenderingContext2D,
    pod: Pod,
    palette: MaterialPalette,
    cx: number,
    cy: number,
    baseR: number,
    timeSec: number
  ): void {
    // 1. Molded recessed well (always visible beneath dome)
    ctx.beginPath();
    ctx.arc(cx, cy, baseR * 1.02, 0, Math.PI * 2);
    ctx.fillStyle = palette.trayWell;
    ctx.fill();
    ctx.strokeStyle = palette.trayWellBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Soft popped crinkle dimple when flat
    const elev = Math.max(0, pod.elevation);
    if (elev < 0.08) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 0.62, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.fill();
      if (pod.flash > 0) {
        ctx.globalAlpha = pod.flash * 0.55;
        ctx.beginPath();
        ctx.arc(cx, cy, baseR * 0.92, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    const color = pod.kind === 'golden' ? palette.goldenColor : palette.podColors[pod.colorIndex];
    const hi = pod.kind === 'golden' ? palette.goldenHighlight : palette.podHighlights[pod.colorIndex];
    const sh = pod.kind === 'golden' ? palette.goldenShadow : palette.podShadows[pod.colorIndex];

    const breathe = pod.kind !== 'normal' ? 1 + Math.sin(timeSec * 7 + pod.wobblePhase) * 0.035 : 1;
    const r = baseR * (0.42 + 0.58 * Math.min(1.12, elev)) * pod.scale * breathe;
    const sprite =
      pod.kind === 'golden'
        ? this.sprites?.getSpecialSprite('golden') ?? null
        : this.sprites?.getPodSprite('bubble', pod.colorIndex) ?? null;

    if (sprite) {
      ctx.save();
      ctx.shadowColor = 'rgba(24, 34, 48, 0.22)';
      ctx.shadowBlur = 7 * elev;
      ctx.shadowOffsetY = 3.5 * elev;
      const drawR = r * 1.03;
      ctx.drawImage(sprite, cx - drawR, cy - drawR, drawR * 2, drawR * 2);
      ctx.restore();
    } else {
      ctx.save();
      // Drop shadow from inflated dome onto tray
      ctx.shadowColor = 'rgba(24, 34, 48, 0.22)';
      ctx.shadowBlur = 7 * elev;
      ctx.shadowOffsetY = 3.5 * elev;

      const grad = ctx.createRadialGradient(
        cx - r * 0.3,
        cy - r * 0.32,
        r * 0.1,
        cx,
        cy,
        r
      );
      grad.addColorStop(0, hi);
      grad.addColorStop(0.56, color);
      grad.addColorStop(1, sh);

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();

      // Glossy curved specular crescent highlight
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = Math.max(2, r * 0.14);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.64, Math.PI * 1.12, Math.PI * 1.48);
      ctx.stroke();

      // Tiny secondary specular dot
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(cx + r * 0.18, cy - r * 0.62, Math.max(1.5, r * 0.08), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    this.drawSpecialMark(ctx, pod, cx, cy, r, timeSec, '#FFFFFF');
  }

  /**
   * Renders an organic 16-vertex soft-body deformable gel/silicone bubble that squashes,
   * stretches toward finger movement, bulges under pressure, and ripples from neighbor pops.
   */
  private drawSquishPod(
    ctx: CanvasRenderingContext2D,
    pod: Pod,
    palette: MaterialPalette,
    cx: number,
    cy: number,
    baseR: number,
    timeSec: number
  ): void {
    // 1. Cushioned silicone tray socket
    ctx.beginPath();
    ctx.arc(cx, cy, baseR * 1.03, 0, Math.PI * 2);
    ctx.fillStyle = palette.trayWell;
    ctx.fill();
    ctx.strokeStyle = palette.trayWellBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const elev = Math.max(0, pod.elevation);
    const shiftX = pod.deformX * baseR * 0.42;
    const shiftY = pod.deformY * baseR * 0.42;

    // Popped recessed silicone membrane still visibly ripples when pressed or bumped
    if (elev < 0.08) {
      ctx.save();
      this.traceSoftBodyContour(
        ctx,
        cx + shiftX * 0.45,
        cy + shiftY * 0.45,
        baseR * 0.66,
        pod.squeeze * 0.45,
        pod.squeezeAngle,
        pod.jiggle * 0.5,
        pod.wobblePhase,
        0
      );
      ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.fill();
      if (pod.flash > 0) {
        ctx.globalAlpha = pod.flash * 0.55;
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    const color = pod.kind === 'golden' ? palette.goldenColor : palette.podColors[pod.colorIndex];
    const hi = pod.kind === 'golden' ? palette.goldenHighlight : palette.podHighlights[pod.colorIndex];
    const sh = pod.kind === 'golden' ? palette.goldenShadow : palette.podShadows[pod.colorIndex];

    const breathe = pod.kind !== 'normal' ? 1 + Math.sin(timeSec * 7 + pod.wobblePhase) * 0.036 : 1;
    const pressureSwell = 1 + pod.pressure * 0.14;
    const r = baseR * (0.44 + 0.58 * Math.min(1.12, elev)) * pod.scale * breathe * pressureSwell;

    const bodyX = cx + shiftX;
    const bodyY = cy + shiftY;
    const wobbleAmp = Math.abs(pod.jiggle) + (pod.isPressed ? 0.22 + pod.pressure * 0.3 : 0);
    const sprite =
      pod.kind === 'golden'
        ? this.sprites?.getSpecialSprite('golden') ?? null
        : this.sprites?.getPodSprite('squish', pod.colorIndex) ?? null;

    if (sprite) {
      // Soft contact shadow following the live deforming contour
      ctx.save();
      ctx.shadowColor = 'rgba(36, 27, 48, 0.24)';
      ctx.shadowBlur = (9 + pod.pressure * 5) * elev;
      ctx.shadowOffsetX = shiftX * 0.25;
      ctx.shadowOffsetY = (4.2 - pod.pressure * 2) * elev;
      this.traceSoftBodyContour(
        ctx,
        bodyX,
        bodyY,
        r * 0.96,
        pod.squeeze,
        pod.squeezeAngle,
        wobbleAmp,
        pod.wobblePhase,
        pod.pressure
      );
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();

      // Clip to live 16-vertex soft-body contour & map biaxially squashed/stretched 3D mochi texture
      const clampedSq = Math.max(-0.38, Math.min(0.72, pod.squeeze));
      const sx = Math.max(0.68, 1 - clampedSq * 0.3);
      const sy = Math.min(1.42, 1 / sx);
      const drawR = r * 1.12;

      ctx.save();
      this.traceSoftBodyContour(
        ctx,
        bodyX,
        bodyY,
        r,
        pod.squeeze,
        pod.squeezeAngle,
        wobbleAmp,
        pod.wobblePhase,
        pod.pressure
      );
      ctx.clip();
      ctx.translate(bodyX, bodyY);
      ctx.rotate(pod.squeezeAngle);
      ctx.scale(sx, sy);
      ctx.rotate(-pod.squeezeAngle);
      ctx.drawImage(sprite, -drawR, -drawR, drawR * 2, drawR * 2);
      ctx.restore();

      if (pod.isPressed && pod.pressure > 0.15) {
        ctx.save();
        this.traceSoftBodyContour(
          ctx,
          bodyX,
          bodyY,
          r * 0.94,
          pod.squeeze,
          pod.squeezeAngle,
          wobbleAmp,
          pod.wobblePhase,
          pod.pressure
        );
        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.36 + pod.pressure * 0.48).toFixed(2)})`;
        ctx.lineWidth = 2 + pod.pressure * 1.8;
        ctx.stroke();

        ctx.globalAlpha = 0.24 + pod.pressure * 0.35;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(bodyX, bodyY, r * (0.28 + pod.pressure * 0.32), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // Procedural fallback before textures finish decoding
      ctx.save();
      ctx.shadowColor = 'rgba(36, 27, 48, 0.24)';
      ctx.shadowBlur = (9 + pod.pressure * 5) * elev;
      ctx.shadowOffsetX = shiftX * 0.25;
      ctx.shadowOffsetY = (4.2 - pod.pressure * 2) * elev;

      this.traceSoftBodyContour(
        ctx,
        bodyX,
        bodyY,
        r,
        pod.squeeze,
        pod.squeezeAngle,
        wobbleAmp,
        pod.wobblePhase,
        pod.pressure
      );

      const grad = ctx.createRadialGradient(
        bodyX - r * 0.22 + shiftX * 0.3,
        bodyY - r * 0.26 + shiftY * 0.3,
        r * 0.08,
        bodyX,
        bodyY,
        r * 1.18
      );
      grad.addColorStop(0, hi);
      grad.addColorStop(0.54, color);
      grad.addColorStop(1, sh);

      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();

      ctx.save();
      this.traceSoftBodyContour(
        ctx,
        bodyX,
        bodyY,
        r * 0.93,
        pod.squeeze,
        pod.squeezeAngle,
        wobbleAmp,
        pod.wobblePhase,
        pod.pressure
      );
      ctx.strokeStyle =
        pod.pressure > 0.2
          ? `rgba(255, 255, 255, ${(0.45 + pod.pressure * 0.45).toFixed(2)})`
          : 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = pod.isPressed ? 2.2 + pod.pressure * 1.6 : 1.5;
      ctx.stroke();

      ctx.translate(bodyX - r * 0.26 + shiftX * 0.25, bodyY - r * 0.3 + shiftY * 0.25);
      ctx.rotate(-0.55 + pod.deformX * 0.45);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.beginPath();
      ctx.ellipse(
        0,
        0,
        Math.max(3, r * (0.29 + pod.pressure * 0.08)),
        Math.max(2, r * (0.14 - pod.pressure * 0.02)),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(r * 0.34, r * 0.06, Math.max(1.5, r * 0.075), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (pod.isPressed && pod.pressure > 0.15) {
        ctx.save();
        ctx.globalAlpha = 0.26 + pod.pressure * 0.36;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(bodyX, bodyY, r * (0.28 + pod.pressure * 0.32), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    this.drawSpecialMark(ctx, pod, bodyX, bodyY, r, timeSec, '#FFFFFF');
  }

  /**
   * Builds a smooth 16-vertex closed quadratic-spline soft-body contour with
   * area-preserving biaxial squash/stretch and multi-harmonic jelly wobble.
   */
  private traceSoftBodyContour(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    squeeze: number,
    squeezeAngle: number,
    wobble: number,
    phase: number,
    pressure: number
  ): void {
    const count = 16;
    const clampedSq = Math.max(-0.38, Math.min(0.72, squeeze));
    const sx = Math.max(0.68, 1 - clampedSq * 0.3);
    const sy = Math.min(1.42, 1 / sx);
    const cosAxis = Math.cos(squeezeAngle);
    const sinAxis = Math.sin(squeezeAngle);
    const clampedWobble = Math.min(1.15, wobble);

    const xs = new Array<number>(count);
    const ys = new Array<number>(count);

    for (let i = 0; i < count; i++) {
      const theta = (i / count) * Math.PI * 2;
      const harmonic =
        clampedWobble *
        (0.085 * Math.sin(2 * theta + phase) + 0.048 * Math.cos(3 * theta - phase * 1.25));
      const strainRipple = pressure > 0.35 ? pressure * 0.03 * Math.sin(4 * theta + phase * 2.2) : 0;
      const localR = radius * (1 + harmonic + strainRipple);

      // Apply area-preserving squash/stretch in principal squeeze frame
      const ux = Math.cos(theta) * sx;
      const uy = Math.sin(theta) * sy;

      // Rotate back to canvas space
      const rx = ux * cosAxis - uy * sinAxis;
      const ry = ux * sinAxis + uy * cosAxis;

      xs[i] = cx + rx * localR;
      ys[i] = cy + ry * localR;
    }

    const startMx = (xs[count - 1] + xs[0]) * 0.5;
    const startMy = (ys[count - 1] + ys[0]) * 0.5;
    ctx.beginPath();
    ctx.moveTo(startMx, startMy);
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      const mx = (xs[i] + xs[next]) * 0.5;
      const my = (ys[i] + ys[next]) * 0.5;
      ctx.quadraticCurveTo(xs[i], ys[i], mx, my);
    }
    ctx.closePath();
  }

  private drawIcePod(
    ctx: CanvasRenderingContext2D,
    pod: Pod,
    palette: MaterialPalette,
    cx: number,
    cy: number,
    baseR: number,
    timeSec: number
  ): void {
    const wellHalf = baseR * 0.98;
    const corner = baseR * 0.34;

    // Frosted recessed ice mold cavity
    this.roundRect(ctx, cx - wellHalf, cy - wellHalf, wellHalf * 2, wellHalf * 2, corner);
    ctx.fillStyle = palette.trayWell;
    ctx.fill();
    ctx.strokeStyle = palette.trayWellBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const elev = Math.max(0, pod.elevation);
    if (elev < 0.08) {
      if (pod.flash > 0) {
        ctx.save();
        ctx.globalAlpha = pod.flash * 0.4;
        this.roundRect(
          ctx,
          cx - wellHalf * 0.84,
          cy - wellHalf * 0.84,
          wellHalf * 1.68,
          wellHalf * 1.68,
          corner * 0.8
        );
        ctx.fillStyle = '#BAE6FD';
        ctx.fill();
        ctx.restore();
      }
      return;
    }

    const color = pod.kind === 'golden' ? palette.goldenColor : palette.podColors[pod.colorIndex];
    const hi = pod.kind === 'golden' ? palette.goldenHighlight : palette.podHighlights[pod.colorIndex];
    const sh = pod.kind === 'golden' ? palette.goldenShadow : palette.podShadows[pod.colorIndex];

    const breathe = pod.kind !== 'normal' ? 1 + Math.sin(timeSec * 7 + pod.wobblePhase) * 0.035 : 1;
    const half = baseR * (0.45 + 0.53 * Math.min(1.1, elev)) * pod.scale * breathe;
    const rad = half * 0.32;
    const sprite =
      pod.kind === 'golden'
        ? this.sprites?.getSpecialSprite('golden') ?? null
        : this.sprites?.getPodSprite('ice', pod.colorIndex) ?? null;

    if (sprite) {
      ctx.save();
      ctx.shadowColor = 'rgba(4, 12, 24, 0.45)';
      ctx.shadowBlur = 10 * elev;
      ctx.shadowOffsetY = 4 * elev;
      const drawHalf = half * 1.04;
      ctx.drawImage(sprite, cx - drawHalf, cy - drawHalf, drawHalf * 2, drawHalf * 2);
      ctx.restore();
    } else {
      ctx.save();
      ctx.shadowColor = 'rgba(4, 12, 24, 0.45)';
      ctx.shadowBlur = 10 * elev;
      ctx.shadowOffsetY = 4 * elev;

      const grad = ctx.createLinearGradient(cx - half, cy - half, cx + half, cy + half);
      grad.addColorStop(0, hi);
      grad.addColorStop(0.45, color);
      grad.addColorStop(1, sh);

      this.roundRect(ctx, cx - half, cy - half, half * 2, half * 2, rad);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();

      // Beveled inner ice crystal top facet
      const inner = half * 0.68;
      ctx.save();
      this.roundRect(ctx, cx - inner, cy - inner, inner * 2, inner * 2, rad * 0.6);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Diagonal crystalline sheen line
      ctx.beginPath();
      ctx.moveTo(cx - half * 0.6, cy - half * 0.2);
      ctx.lineTo(cx - half * 0.2, cy - half * 0.6);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }

    this.drawSpecialMark(ctx, pod, cx, cy, half, timeSec, '#FFFFFF');
  }

  private drawMechPod(
    ctx: CanvasRenderingContext2D,
    pod: Pod,
    palette: MaterialPalette,
    cx: number,
    cy: number,
    cellSize: number,
    timeSec: number
  ): void {
    const outerHalf = cellSize * 0.44;
    const rad = Math.max(5, cellSize * 0.14);

    // 1. Switch socket cutout on aluminum plate
    this.roundRect(ctx, cx - outerHalf, cy - outerHalf, outerHalf * 2, outerHalf * 2, rad);
    ctx.fillStyle = palette.trayWell;
    ctx.fill();
    ctx.strokeStyle = palette.trayWellBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    const elev = Math.max(0, pod.elevation);
    const color = pod.kind === 'golden' ? palette.goldenColor : palette.podColors[pod.colorIndex];
    const hi = pod.kind === 'golden' ? palette.goldenHighlight : palette.podHighlights[pod.colorIndex];
    const sh = pod.kind === 'golden' ? palette.goldenShadow : palette.podShadows[pod.colorIndex];

    // Switch cross-stem (+) exposed when keycap is depressed/popped, with underglow LED burst!
    if (elev < 0.15) {
      const stemSize = outerHalf * 0.34;
      const stemThick = Math.max(2.5, outerHalf * 0.13);
      if (pod.flash > 0) {
        ctx.save();
        ctx.globalAlpha = pod.flash * 0.75;
        ctx.shadowColor = palette.accent;
        ctx.shadowBlur = 12;
        this.roundRect(
          ctx,
          cx - outerHalf * 0.78,
          cy - outerHalf * 0.78,
          outerHalf * 1.56,
          outerHalf * 1.56,
          rad * 0.7
        );
        ctx.fillStyle = palette.accent;
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#4B5565';
      ctx.fillRect(cx - stemSize, cy - stemThick / 2, stemSize * 2, stemThick);
      ctx.fillRect(cx - stemThick / 2, cy - stemSize, stemThick, stemSize * 2);
      return;
    }

    // 2. Sculpted 3D PBT keycap
    const breathe = pod.kind !== 'normal' ? 1 + Math.sin(timeSec * 7 + pod.wobblePhase) * 0.03 : 1;
    const half = outerHalf * (0.7 + 0.27 * Math.min(1.06, elev)) * pod.scale * breathe;
    const liftY = -3.5 * elev;
    const sprite =
      pod.kind === 'golden'
        ? this.sprites?.getSpecialSprite('golden') ?? null
        : this.sprites?.getPodSprite('mech', pod.colorIndex) ?? null;

    ctx.save();
    if (sprite) {
      ctx.shadowColor = 'rgba(10, 12, 18, 0.42)';
      ctx.shadowBlur = 7 * elev;
      ctx.shadowOffsetY = 3.5 * elev;
      const drawHalf = half * 1.04;
      ctx.drawImage(sprite, cx - drawHalf, cy - drawHalf + liftY, drawHalf * 2, drawHalf * 2);
      ctx.shadowColor = 'transparent';
    } else {
      // Keycap base skirt (3D height)
      this.roundRect(ctx, cx - half, cy - half + 2, half * 2, half * 2, rad);
      ctx.fillStyle = sh;
      ctx.fill();

      // Keycap main body lifted upward
      this.roundRect(ctx, cx - half, cy - half + liftY, half * 2, half * 1.92, rad);
      ctx.fillStyle = color;
      ctx.fill();

      // Concave top dish surface
      const dishHalf = half * 0.74;
      const dishGrad = ctx.createLinearGradient(
        cx - dishHalf,
        cy - dishHalf + liftY,
        cx + dishHalf,
        cy + dishHalf + liftY
      );
      dishGrad.addColorStop(0, color);
      dishGrad.addColorStop(1, hi);
      this.roundRect(
        ctx,
        cx - dishHalf,
        cy - dishHalf + liftY - half * 0.04,
        dishHalf * 2,
        dishHalf * 1.88,
        rad * 0.72
      );
      ctx.fillStyle = dishGrad;
      ctx.fill();
    }

    // Crisp key legend (especially cool on desktop & mech theme!)
    const isLightKeycap = pod.kind === 'golden' || pod.colorIndex === 0;
    const ink = isLightKeycap ? '#242933' : 'rgba(255, 255, 255, 0.92)';
    if (pod.kind === 'normal') {
      const legend = this.showKeyHints ? KEYBOARD_GRID_LABELS[pod.index] : '•';
      ctx.fillStyle = ink;
      ctx.globalAlpha = this.showKeyHints ? 0.65 : 0.3;
      ctx.font = `700 ${Math.max(10, Math.round(half * 0.52))}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(legend, cx, cy + liftY - half * 0.04);
    }
    ctx.restore();

    this.drawSpecialMark(ctx, pod, cx, cy + liftY - half * 0.04, half * 0.92, timeSec, ink);
  }

  private drawCeramicPod(
    ctx: CanvasRenderingContext2D,
    pod: Pod,
    palette: MaterialPalette,
    cx: number,
    cy: number,
    baseR: number,
    timeSec: number
  ): void {
    const wellHalf = baseR * 0.98;
    const wellRad = baseR * 0.42;

    this.roundRect(ctx, cx - wellHalf, cy - wellHalf, wellHalf * 2, wellHalf * 2, wellRad);
    ctx.fillStyle = palette.trayWell;
    ctx.fill();
    ctx.strokeStyle = palette.trayWellBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const elev = Math.max(0, pod.elevation);
    if (elev < 0.08) {
      if (pod.flash > 0) {
        ctx.save();
        ctx.globalAlpha = pod.flash * 0.45;
        this.roundRect(
          ctx,
          cx - wellHalf * 0.85,
          cy - wellHalf * 0.85,
          wellHalf * 1.7,
          wellHalf * 1.7,
          wellRad * 0.8
        );
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.restore();
      }
      return;
    }

    const color = pod.kind === 'golden' ? palette.goldenColor : palette.podColors[pod.colorIndex];
    const hi = pod.kind === 'golden' ? palette.goldenHighlight : palette.podHighlights[pod.colorIndex];
    const sh = pod.kind === 'golden' ? palette.goldenShadow : palette.podShadows[pod.colorIndex];

    const breathe = pod.kind !== 'normal' ? 1 + Math.sin(timeSec * 7 + pod.wobblePhase) * 0.032 : 1;
    const half = baseR * (0.45 + 0.54 * Math.min(1.1, elev)) * pod.scale * breathe;
    const rad = half * 0.44;
    const sprite =
      pod.kind === 'golden'
        ? this.sprites?.getSpecialSprite('golden') ?? null
        : this.sprites?.getPodSprite('ceramic', pod.colorIndex) ?? null;

    if (sprite) {
      ctx.save();
      ctx.shadowColor = 'rgba(29, 43, 36, 0.24)';
      ctx.shadowBlur = 8 * elev;
      ctx.shadowOffsetY = 3.5 * elev;
      const drawHalf = half * 1.04;
      ctx.drawImage(sprite, cx - drawHalf, cy - drawHalf, drawHalf * 2, drawHalf * 2);
      ctx.restore();
    } else {
      ctx.save();
      ctx.shadowColor = 'rgba(29, 43, 36, 0.22)';
      ctx.shadowBlur = 8 * elev;
      ctx.shadowOffsetY = 3.5 * elev;

      const grad = ctx.createLinearGradient(cx - half, cy - half, cx + half, cy + half);
      grad.addColorStop(0, hi);
      grad.addColorStop(0.35, color);
      grad.addColorStop(1, sh);

      this.roundRect(ctx, cx - half, cy - half, half * 2, half * 2, rad);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();

      // Kiln-fired porcelain gloss strip
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = Math.max(2, half * 0.12);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - half * 0.5, cy - half * 0.58);
      ctx.lineTo(cx + half * 0.16, cy - half * 0.58);
      ctx.stroke();
      ctx.restore();
    }

    this.drawSpecialMark(ctx, pod, cx, cy, half, timeSec, '#FFFFFF');
  }

  private drawSpecialMark(
    ctx: CanvasRenderingContext2D,
    pod: Pod,
    cx: number,
    cy: number,
    radius: number,
    timeSec: number,
    color: string
  ): void {
    if (pod.kind === 'normal') return;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;

    if (pod.kind === 'pulse') {
      const starSprite = this.sprites?.getSpecialSprite('pulse') ?? null;
      if (starSprite) {
        const pulseScale = 1 + Math.sin(timeSec * 8 + pod.wobblePhase) * 0.08;
        const size = radius * 1.18 * pulseScale;
        ctx.shadowColor = 'rgba(255, 224, 130, 0.65)';
        ctx.shadowBlur = 8;
        ctx.drawImage(starSprite, cx - size / 2, cy - size / 2, size, size);
      } else {
        const pulseR = radius * (0.42 + Math.sin(timeSec * 8) * 0.06);
        ctx.globalAlpha = 0.92;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
        ctx.stroke();

        const star = radius * 0.26;
        ctx.beginPath();
        ctx.moveTo(cx, cy - star);
        ctx.quadraticCurveTo(cx, cy, cx + star, cy);
        ctx.quadraticCurveTo(cx, cy, cx, cy + star);
        ctx.quadraticCurveTo(cx, cy, cx - star, cy);
        ctx.quadraticCurveTo(cx, cy, cx, cy - star);
        ctx.fill();
      }
    } else if (pod.kind === 'cross') {
      const crossSprite = this.sprites?.getSpecialSprite('cross') ?? null;
      if (crossSprite) {
        const pulseScale = 1 + Math.sin(timeSec * 8 + pod.wobblePhase) * 0.07;
        const size = radius * 1.14 * pulseScale;
        ctx.shadowColor = 'rgba(56, 189, 248, 0.55)';
        ctx.shadowBlur = 8;
        ctx.drawImage(crossSprite, cx - size / 2, cy - size / 2, size, size);
      } else {
        const arm = radius * 0.46;
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = Math.max(2.4, radius * 0.14);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - arm, cy);
        ctx.lineTo(cx + arm, cy);
        ctx.moveTo(cx, cy - arm);
        ctx.lineTo(cx, cy + arm);
        ctx.stroke();
      }
    } else if (pod.kind === 'golden') {
      const gemSprite = this.sprites?.getSpecialSprite('gem') ?? null;
      if (gemSprite) {
        const twinkle = 0.84 + Math.sin(timeSec * 10 + pod.wobblePhase) * 0.16;
        const size = radius * 0.88 * twinkle;
        ctx.globalAlpha = 0.92;
        ctx.drawImage(gemSprite, cx - size / 2, cy - size / 2, size, size);
      } else {
        const d = radius * 0.26;
        ctx.globalAlpha = 0.78 + Math.sin(timeSec * 10 + pod.wobblePhase) * 0.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy - d);
        ctx.lineTo(cx + d * 0.75, cy);
        ctx.lineTo(cx, cy + d);
        ctx.lineTo(cx - d * 0.75, cy);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawBeams(ctx: CanvasRenderingContext2D, engine: CrackleEngine, m: BoardMetrics): void {
    for (const beam of engine.beams) {
      const alpha = Math.max(0, beam.life / beam.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.45;
      ctx.fillStyle = beam.color;
      if (beam.orientation === 'row') {
        const y = m.gridY + beam.gridIndex * m.cellSize + m.cellSize * 0.2;
        this.roundRect(ctx, m.gridX, y, GRID_COLS * m.cellSize, m.cellSize * 0.6, m.cellSize * 0.3);
      } else {
        const x = m.gridX + beam.gridIndex * m.cellSize + m.cellSize * 0.2;
        this.roundRect(ctx, x, m.gridY, m.cellSize * 0.6, GRID_ROWS * m.cellSize, m.cellSize * 0.3);
      }
      ctx.fill();
      ctx.restore();
    }
  }

  private drawTrails(
    ctx: CanvasRenderingContext2D,
    trails: Map<number, TrailPoint[]>,
    palette: MaterialPalette,
    feverActive: boolean
  ): void {
    for (const points of trails.values()) {
      if (points.length < 2) continue;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < points.length; i++) {
        const p0 = points[i - 1];
        const p1 = points[i];
        const life = Math.max(0, 1 - p1.age / 0.16);
        if (life <= 0) continue;
        ctx.strokeStyle = feverActive ? palette.goldenColor : palette.trailColor;
        ctx.globalAlpha = life * (feverActive ? 0.72 : 0.9);
        ctx.lineWidth = Math.max(2, life * 11);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, engine: CrackleEngine, m: BoardMetrics): void {
    for (const p of engine.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      const px = m.gridX + p.x * m.cellSize;
      const py = m.gridY + p.y * m.cellSize;
      const size = p.size * m.cellSize;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(px, py);
      ctx.rotate(p.rotation);

      if (p.shape === 'bubble') {
        ctx.strokeStyle = p.color;
        ctx.fillStyle = p.highlight;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, size, 0, Math.PI * 2);
        ctx.globalAlpha = alpha * 0.35;
        ctx.fill();
        ctx.globalAlpha = alpha * 0.9;
        ctx.stroke();
      } else if (p.shape === 'droplet') {
        // Glossy elongated silicone/gelatin bead aligned to velocity
        const velAngle = Math.atan2(p.vy, p.vx);
        ctx.rotate(velAngle - p.rotation);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, size * 1.45, size * 0.78, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.highlight;
        ctx.globalAlpha = alpha * 0.85;
        ctx.beginPath();
        ctx.ellipse(-size * 0.25, -size * 0.18, size * 0.48, size * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'shard') {
        ctx.fillStyle = p.highlight;
        ctx.beginPath();
        ctx.moveTo(0, -size * 1.2);
        ctx.lineTo(size * 0.9, 0.2 * size);
        ctx.lineTo(-size * 0.2, size);
        ctx.lineTo(-size * 0.85, -0.3 * size);
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === 'spark') {
        ctx.fillStyle = p.color;
        this.roundRect(ctx, -size * 0.9, -size * 0.3, size * 1.8, size * 0.6, size * 0.3);
        ctx.fill();
      } else {
        // Ceramic polygonal wafer crumb
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(-size, -size * 0.6);
        ctx.lineTo(size * 0.8, -size * 0.8);
        ctx.lineTo(size, size * 0.7);
        ctx.lineTo(-size * 0.5, size * 0.9);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawFloatingTexts(
    ctx: CanvasRenderingContext2D,
    engine: CrackleEngine,
    m: BoardMetrics,
    palette: MaterialPalette
  ): void {
    for (const item of engine.floatingTexts) {
      const progress = 1 - item.life / item.maxLife;
      const alpha = progress < 0.7 ? 1 : Math.max(0, 1 - (progress - 0.7) / 0.3);
      const px = m.gridX + item.x * m.cellSize;
      const py = m.gridY + item.y * m.cellSize;
      const fontSize = Math.round(Math.max(13, m.cellSize * 0.31) * item.scale);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", "PingFang SC", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.lineWidth = 4;
      ctx.strokeStyle = palette.isDark ? 'rgba(12, 22, 34, 0.88)' : 'rgba(255, 255, 255, 0.92)';
      ctx.strokeText(item.text, px, py);
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, px, py);
      ctx.restore();
    }
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
}
