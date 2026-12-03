import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

export async function initNativePlatform(isDarkTheme: boolean, bgHex: string): Promise<void> {
  updateWebThemeColor(bgHex);

  if (!Capacitor.isNativePlatform()) {
    registerServiceWorker();
    return;
  }

  try {
    await StatusBar.setOverlaysWebView({ overlay: true });
    await StatusBar.setStyle({ style: isDarkTheme ? Style.Dark : Style.Light });
    if (Capacitor.getPlatform() === 'android') {
      await StatusBar.setBackgroundColor({ color: bgHex });
    }
  } catch {
    // StatusBar plugin may be unavailable in some webviews
  }
}

export async function syncPlatformStatusBar(isDarkTheme: boolean, bgHex: string): Promise<void> {
  updateWebThemeColor(bgHex);

  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setStyle({ style: isDarkTheme ? Style.Dark : Style.Light });
    if (Capacitor.getPlatform() === 'android') {
      await StatusBar.setBackgroundColor({ color: bgHex });
    }
  } catch {
    // Ignore
  }
}

function updateWebThemeColor(bgHex: string): void {
  const meta = document.getElementById('meta-theme-color');
  if (meta) {
    meta.setAttribute('content', bgHex);
  }
}

function registerServiceWorker(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Offline cache is progressive enhancement
    });
  });
}
