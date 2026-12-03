import { CrackleEngine } from './engine';
import { KEY_TO_POD_INDEX } from './materials';
import { CrackleRenderer } from './renderer';
import type { TrailPoint } from './types';

export interface InputCallbacks {
  onFirstGesture: () => void;
  onQuickRestart?: () => void;
}

/**
 * Unified multi-touch PointerEvent + desktop keyboard input controller.
 * Supports simultaneous multi-finger swiping, soft-body press/kneading, two-finger pinching,
 * and fast keyboard tapping on Web.
 */
export class InputController {
  private canvas: HTMLCanvasElement;
  private engine: CrackleEngine;
  private renderer: CrackleRenderer;
  private callbacks: InputCallbacks;

  private activePointers = new Map<number, { x: number; y: number }>();
  private pressedPodByPointer = new Map<number, number>();
  private prevPinchDist: number | null = null;
  public readonly trails = new Map<number, TrailPoint[]>();

  private cleanupFns: Array<() => void> = [];

  constructor(
    canvas: HTMLCanvasElement,
    engine: CrackleEngine,
    renderer: CrackleRenderer,
    callbacks: InputCallbacks
  ) {
    this.canvas = canvas;
    this.engine = engine;
    this.renderer = renderer;
    this.callbacks = callbacks;
    this.bindEvents();
  }

  public updateTrails(dtSec: number): void {
    for (const [id, points] of this.trails.entries()) {
      for (let i = points.length - 1; i >= 0; i--) {
        points[i].age += dtSec;
        if (points[i].age > 0.16) {
          points.splice(i, 1);
        }
      }
      if (points.length === 0 && !this.activePointers.has(id)) {
        this.trails.delete(id);
      }
    }
  }

  public destroy(): void {
    for (const fn of this.cleanupFns) {
      fn();
    }
    this.cleanupFns = [];
    this.activePointers.clear();
    this.pressedPodByPointer.clear();
    this.prevPinchDist = null;
    this.trails.clear();
  }

  private bindEvents(): void {
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      this.callbacks.onFirstGesture();

      const pos = this.toLocal(e.clientX, e.clientY);
      this.activePointers.set(e.pointerId, pos);
      this.pushTrail(e.pointerId, pos.x, pos.y);
      this.syncPinchBaseline();

      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic or detached pointer events may not support capture
      }

      const podIdx = this.renderer.hitTestLocal(pos.x, pos.y);
      if (podIdx !== -1) {
        const { ox, oy } = this.renderer.podOffsetLocal(podIdx, pos.x, pos.y);
        const poppedImmediately = this.engine.pressPod(podIdx, ox, oy);
        if (!poppedImmediately && this.engine.getMaterial() === 'squish') {
          this.pressedPodByPointer.set(e.pointerId, podIdx);
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const prev = this.activePointers.get(e.pointerId);
      if (!prev) return;
      e.preventDefault();

      const pos = this.toLocal(e.clientX, e.clientY);
      const cellSize = Math.max(1, this.renderer.getMetrics().cellSize);
      const dragVx = (pos.x - prev.x) / cellSize;
      const dragVy = (pos.y - prev.y) / cellSize;

      this.activePointers.set(e.pointerId, pos);
      this.pushTrail(e.pointerId, pos.x, pos.y);

      // Multi-touch two-finger pinch detection for soft-body 'squish' bubbles
      if (this.engine.getMaterial() === 'squish' && this.activePointers.size >= 2) {
        this.handleTwoFingerPinch();
      }

      const pressedIdx = this.pressedPodByPointer.get(e.pointerId);
      const currentIdx = this.renderer.hitTestLocal(pos.x, pos.y);

      if (pressedIdx !== undefined && this.engine.getMaterial() === 'squish') {
        if (currentIdx === pressedIdx) {
          const { ox, oy } = this.renderer.podOffsetLocal(pressedIdx, pos.x, pos.y);
          const burst = this.engine.kneadPod(pressedIdx, ox, oy, dragVx, dragVy);
          if (burst) {
            this.pressedPodByPointer.delete(e.pointerId);
          }
          return;
        }
        // Swiped out of pressed pod -> release & pop immediately for crisp fast-swipe flow!
        this.engine.releasePod(pressedIdx, dragVx, dragVy);
        this.pressedPodByPointer.delete(e.pointerId);
      }

      const cells = this.renderer.traceSegmentCells(prev.x, prev.y, pos.x, pos.y);
      for (const idx of cells) {
        if (idx === pressedIdx) continue;
        this.engine.interactPod(idx, dragVx, dragVy);
      }
    };

    const onPointerEnd = (e: PointerEvent) => {
      const pressedIdx = this.pressedPodByPointer.get(e.pointerId);
      if (pressedIdx !== undefined) {
        this.engine.releasePod(pressedIdx);
        this.pressedPodByPointer.delete(e.pointerId);
      }

      this.activePointers.delete(e.pointerId);
      this.syncPinchBaseline();

      try {
        if (this.canvas.hasPointerCapture(e.pointerId)) {
          this.canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    };

    const onContextMenu = (e: Event) => {
      e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      this.callbacks.onFirstGesture();

      if (e.key === 'Enter' && this.engine.getPhase() === 'finished') {
        e.preventDefault();
        this.callbacks.onQuickRestart?.();
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        this.engine.triggerQuickBurst();
        return;
      }

      const mappedIndex = KEY_TO_POD_INDEX[e.key.toLowerCase()];
      if (mappedIndex !== undefined) {
        e.preventDefault();
        this.engine.interactPod(mappedIndex);
      }
    };

    this.canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
    this.canvas.addEventListener('pointermove', onPointerMove, { passive: false });
    this.canvas.addEventListener('pointerup', onPointerEnd);
    this.canvas.addEventListener('pointercancel', onPointerEnd);
    this.canvas.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);

    this.cleanupFns.push(
      () => this.canvas.removeEventListener('pointerdown', onPointerDown),
      () => this.canvas.removeEventListener('pointermove', onPointerMove),
      () => this.canvas.removeEventListener('pointerup', onPointerEnd),
      () => this.canvas.removeEventListener('pointercancel', onPointerEnd),
      () => this.canvas.removeEventListener('contextmenu', onContextMenu),
      () => window.removeEventListener('keydown', onKeyDown)
    );
  }

  private syncPinchBaseline(): void {
    if (this.activePointers.size < 2) {
      this.prevPinchDist = null;
      return;
    }
    const [p1, p2] = Array.from(this.activePointers.values());
    this.prevPinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  }

  private handleTwoFingerPinch(): void {
    const [p1, p2] = Array.from(this.activePointers.values());
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (this.prevPinchDist === null) {
      this.prevPinchDist = dist;
      return;
    }

    const deltaPx = this.prevPinchDist - dist;
    this.prevPinchDist = dist;

    // Only squeeze when fingers actively pinch closer together
    if (deltaPx <= 1.2) return;

    const cellSize = Math.max(1, this.renderer.getMetrics().cellSize);
    const midX = (p1.x + p2.x) * 0.5;
    const midY = (p1.y + p2.y) * 0.5;
    const { gx, gy } = this.renderer.localToGrid(midX, midY);
    const axisAngle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const strength = Math.min(0.65, (deltaPx / cellSize) * 1.45);
    this.engine.applyPinch(gx, gy, axisAngle, strength);
  }

  private toLocal(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  }

  private pushTrail(pointerId: number, x: number, y: number): void {
    let list = this.trails.get(pointerId);
    if (!list) {
      list = [];
      this.trails.set(pointerId, list);
    }
    list.push({ x, y, age: 0 });
    if (list.length > 22) {
      list.shift();
    }
  }
}
