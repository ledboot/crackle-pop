import { describe, expect, it, vi } from 'vitest';

import { BLITZ_DURATION_MS, CrackleEngine, TOTAL_PODS } from '../src/game/engine';
import type { FeedbackEvent, RoundSummary } from '../src/game/types';

describe('CrackleEngine core gameplay', () => {
  it('generates identical opening boards for the same Challenge seed', () => {
    const engineA = new CrackleEngine();
    const engineB = new CrackleEngine();

    engineA.resetRound('challenge', 'POP-TEST', 0);
    engineB.resetRound('challenge', 'pop-test', 0);

    const snapshotA = engineA.pods.map((p) => `${p.state}:${p.kind}:${p.colorIndex}`);
    const snapshotB = engineB.pods.map((p) => `${p.state}:${p.kind}:${p.colorIndex}`);

    expect(snapshotA).toEqual(snapshotB);
    expect(engineA.countInflated()).toBeGreaterThan(10);
  });

  it('starts the 45s timer on the very first pop and triggers same-color domino chains', () => {
    const events: FeedbackEvent[] = [];
    const engine = new CrackleEngine({
      onFeedback: (ev) => events.push(ev)
    });
    engine.resetRound('blitz', 'CHAIN-SEED', 0);

    expect(engine.getPhase()).toBe('ready');

    // Craft an explicit 3-pod horizontal same-color cluster
    for (const pod of engine.pods) {
      pod.state = 'flat';
    }
    for (const idx of [0, 1, 2]) {
      engine.pods[idx].state = 'inflated';
      engine.pods[idx].kind = 'normal';
      engine.pods[idx].colorIndex = 1;
      engine.pods[idx].elevation = 1;
    }

    const hit = engine.interactPod(0);
    expect(hit).toBe(true);
    expect(engine.getPhase()).toBe('playing');
    expect(engine.pods[0].state).toBe('flat');

    // Step 200ms forward so domino chain propagates through indices 1 and 2
    for (let i = 0; i < 10; i++) {
      engine.step(25);
    }

    expect(engine.pods[1].state).toBe('flat');
    expect(engine.pods[2].state).toBe('flat');
    expect(engine.getHudSnapshot().poppedCount).toBeGreaterThanOrEqual(3);
    expect(events.filter((e) => e.type === 'pop').length).toBeGreaterThanOrEqual(3);
  });

  it('triggers pulse 3x3 and cross row/column shockwave clears', () => {
    const events: FeedbackEvent[] = [];
    const engine = new CrackleEngine({
      onFeedback: (ev) => events.push(ev)
    });
    engine.resetRound('zen', 'ZEN-SPECIAL', 0);

    // Normalize pods with checkerboard colors so only the cross blast clears row 2 and col 2
    for (const pod of engine.pods) {
      pod.state = 'inflated';
      pod.kind = 'normal';
      pod.colorIndex = (pod.row + pod.col) % 4;
      pod.elevation = 1;
    }

    // Put a cross pod at row 2, col 2 (index 14)
    engine.pods[14].kind = 'cross';
    engine.interactPod(14);

    // Advance enough time for cross beams to sweep the full row and column
    for (let i = 0; i < 15; i++) {
      engine.step(20);
    }

    expect(events.some((e) => e.type === 'cross')).toBe(true);
    // Entire row 2 (indices 12..17) should be cleared
    for (let col = 0; col < 6; col++) {
      expect(engine.pods[2 * 6 + col].state).toBe('flat');
    }
    // Entire col 2 should be cleared
    for (let row = 0; row < 7; row++) {
      expect(engine.pods[row * 6 + 2].state).toBe('flat');
    }

    // Also verify Pulse 3x3 clear at row 5, col 4 (index 34)
    engine.pods[34].state = 'inflated';
    engine.pods[34].kind = 'pulse';
    engine.interactPod(34);
    for (let i = 0; i < 10; i++) {
      engine.step(20);
    }
    expect(events.some((e) => e.type === 'pulse')).toBe(true);
    expect(engine.pods[4 * 6 + 3].state).toBe('flat');
    expect(engine.pods[6 * 6 + 5].state).toBe('flat');
  });

  it('activates FEVER overdrive in Blitz mode and inflates golden pods', () => {
    const events: FeedbackEvent[] = [];
    const engine = new CrackleEngine({
      onFeedback: (ev) => events.push(ev)
    });
    engine.resetRound('blitz', 'FEVER-SEED', 0);

    // Pop repeatedly to fill the Fever bar
    for (let round = 0; round < 35; round++) {
      const target = engine.pods.find((p) => p.state === 'inflated');
      if (target) {
        engine.interactPod(target.index);
      }
      engine.step(40);
      if (engine.getHudSnapshot().feverActive) break;
    }

    expect(engine.getHudSnapshot().feverActive).toBe(true);
    expect(events.some((e) => e.type === 'fever_start')).toBe(true);
    expect(engine.pods.some((p) => p.state === 'inflated' && p.kind === 'golden')).toBe(true);
  });

  it('fills all 42 pods in Zen mode and auto-refills cleanly after clearing the whole sheet', () => {
    const engine = new CrackleEngine();
    engine.resetRound('zen', 'ZEN-FULL', 0);

    expect(engine.countInflated()).toBe(TOTAL_PODS);

    // Pop every single pod on the sheet
    for (const pod of engine.pods) {
      if (pod.state === 'inflated') {
        engine.interactPod(pod.index);
      }
    }
    // Drain scheduled domino chains
    for (let i = 0; i < 25; i++) {
      engine.step(40);
    }
    // Wait past auto-refill delay (340ms)
    for (let i = 0; i < 15; i++) {
      engine.step(40);
    }

    expect(engine.countInflated()).toBe(TOTAL_PODS);
    expect(engine.getZenTotalPopped()).toBeGreaterThanOrEqual(TOTAL_PODS);
  });

  it('completes a 45s Blitz round cleanly and reports RoundSummary', () => {
    const onFinished = vi.fn<(summary: RoundSummary) => void>();
    const engine = new CrackleEngine({
      onRoundFinished: onFinished
    });
    engine.resetRound('blitz', 'FINISH-TEST', 50);

    const firstInflated = engine.pods.find((p) => p.state === 'inflated')!;
    engine.interactPod(firstInflated.index);
    expect(engine.getPhase()).toBe('playing');

    // Simulate full 45s clock in 50ms steps
    const steps = Math.ceil((BLITZ_DURATION_MS + 200) / 50);
    for (let i = 0; i < steps; i++) {
      engine.step(50);
    }

    expect(engine.getPhase()).toBe('finished');
    expect(onFinished).toHaveBeenCalledTimes(1);
    const summary = onFinished.mock.calls[0][0];
    expect(summary.score).toBeGreaterThan(0);
    expect(summary.poppedCount).toBeGreaterThan(0);
  });

  it('deforms squishy bubbles on press/knead, ripples neighbors, and bursts on peak pressure or release', () => {
    const events: FeedbackEvent[] = [];
    const engine = new CrackleEngine({
      onFeedback: (ev) => events.push(ev)
    });
    engine.setMaterial('squish');
    engine.resetRound('zen', 'SQUISH-TEST', 0);

    // Normalize colors so we isolate soft-body deformation & neighbor ripple cleanly
    for (const pod of engine.pods) {
      pod.state = 'inflated';
      pod.kind = 'normal';
      pod.colorIndex = (pod.row + pod.col) % 4;
      pod.elevation = 1;
      pod.deformVx = 0;
      pod.deformVy = 0;
      pod.jiggleVel = 0;
    }

    const centerIdx = 3 * 6 + 2; // row 3, col 2
    const neighborIdx = 3 * 6 + 3; // row 3, col 3

    // Press starts live compression instead of instant vanishing
    const poppedOnDown = engine.pressPod(centerIdx, 0.25, -0.2);
    expect(poppedOnDown).toBe(false);
    expect(engine.pods[centerIdx].isPressed).toBe(true);
    expect(engine.pods[centerIdx].squeeze).toBeGreaterThan(0.2);
    expect(Math.abs(engine.pods[centerIdx].deformX)).toBeGreaterThan(0.05);
    expect(engine.pods[neighborIdx].deformVx).toBeGreaterThan(0);
    expect(events.some((e) => e.type === 'squish')).toBe(true);

    // Kneading + holding builds pressure and auto-bursts with gel droplets
    for (let i = 0; i < 12; i++) {
      engine.kneadPod(centerIdx, 0.35, 0.15, 0.4, 0.2);
      engine.step(20);
      if (engine.pods[centerIdx].state === 'flat') {
        break;
      }
    }
    expect(engine.pods[centerIdx].state).toBe('flat');
    expect(engine.particles.some((p) => p.shape === 'droplet')).toBe(true);
    expect(engine.pods[neighborIdx].jiggleVel).toBeGreaterThan(1);

    // Quick press + release on another pod snaps and bursts immediately
    const quickIdx = 1 * 6 + 1;
    engine.pressPod(quickIdx, 0, 0);
    expect(engine.pods[quickIdx].state).toBe('inflated');
    const released = engine.releasePod(quickIdx);
    expect(released).toBe(true);
    expect(engine.pods[quickIdx].state).toBe('flat');
  });

  it('supports two-finger pinch compression and bursting in squish material', () => {
    const engine = new CrackleEngine();
    engine.setMaterial('squish');
    engine.resetRound('zen', 'PINCH-TEST', 0);

    for (const pod of engine.pods) {
      pod.state = 'inflated';
      pod.kind = 'normal';
      pod.colorIndex = (pod.row + pod.col) % 4;
      pod.elevation = 1;
      pod.pressure = 0;
    }

    // Repeated inward pinch around grid (2.5, 3.5) -> row 3, col 2
    let totalPopped = 0;
    for (let i = 0; i < 4; i++) {
      totalPopped += engine.applyPinch(2.5, 3.5, 0.3, 0.35);
      engine.step(16);
    }

    expect(totalPopped).toBeGreaterThanOrEqual(1);
    expect(engine.pods[3 * 6 + 2].state).toBe('flat');
  });
});
