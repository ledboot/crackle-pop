import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export type HapticStrength = 'light' | 'medium' | 'heavy' | 'success' | 'wave';

/**
 * Cross-platform tactile haptics bridge:
 * - iOS / Android native app (Capacitor): uses native Taptic Engine / Android HapticFeedback.
 * - Android mobile web: falls back to navigator.vibrate().
 * - iOS Safari / Desktop web: cleanly no-ops without throwing.
 */
export class HapticsBridge {
  private enabled = true;
  private lastPulseAt = 0;
  private readonly isNative: boolean;

  constructor(initialEnabled = true) {
    this.enabled = initialEnabled;
    this.isNative = Capacitor.isNativePlatform();
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public trigger(strength: HapticStrength): void {
    if (!this.enabled) return;

    const now = performance.now();
    // Prevent motor saturation during rapid 120Hz multi-finger swipes
    const minInterval = strength === 'light' ? 22 : 35;
    if (now - this.lastPulseAt < minInterval) return;
    this.lastPulseAt = now;

    if (this.isNative) {
      void this.triggerNative(strength);
      return;
    }

    this.triggerWeb(strength);
  }

  private async triggerNative(strength: HapticStrength): Promise<void> {
    try {
      switch (strength) {
        case 'light':
          await Haptics.impact({ style: ImpactStyle.Light });
          break;
        case 'medium':
          await Haptics.impact({ style: ImpactStyle.Medium });
          break;
        case 'heavy':
          await Haptics.impact({ style: ImpactStyle.Heavy });
          break;
        case 'success':
          await Haptics.notification({ type: NotificationType.Success });
          break;
        case 'wave':
          await Haptics.selectionChanged();
          break;
      }
    } catch {
      // Ignore unsupported hardware errors gracefully
    }
  }

  private triggerWeb(strength: HapticStrength): void {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
      return;
    }

    try {
      switch (strength) {
        case 'light':
          navigator.vibrate(8);
          break;
        case 'medium':
          navigator.vibrate(14);
          break;
        case 'heavy':
          navigator.vibrate([18, 16, 26]);
          break;
        case 'success':
          navigator.vibrate([14, 24, 18, 24, 28]);
          break;
        case 'wave':
          navigator.vibrate(6);
          break;
      }
    } catch {
      // Some browsers restrict vibrate before user gesture
    }
  }
}
