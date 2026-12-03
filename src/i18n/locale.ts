import type { Locale, MaterialId } from '../game/types';

export interface LocaleStrings {
  htmlLang: string;
  pageTitle: string;
  brandTitle: string;
  langSwitchLabel: string;
  langSwitchAria: string;
  materialsAria: string;
  modeAria: string;
  canvasAria: string;
  soundOnTitle: string;
  soundOffTitle: string;
  soundAria: string;
  hapticsOnTitle: string;
  hapticsOffTitle: string;
  hapticsAria: string;
  restartTitle: string;
  restartAria: string;
  materialNames: Record<MaterialId, { name: string; short: string }>;
  modes: {
    blitz: string;
    zen: string;
    challenge: string;
  };
  hud: {
    zenPopped: (count: number) => string;
    zenTotalLabel: string;
    zenRefill: string;
    bestScore: (score: string) => string;
    comboLit: (combo: number) => string;
    comboIdle: string;
    feverLabel: string;
    feverActiveLabel: string;
    hintZenDefault: string;
    hintZenSquish: string;
    hintReadyDefault: string;
    hintReadySquish: string;
    hintFever: (sec: string) => string;
    hintPlayingDefault: string;
    hintPlayingSquish: string;
  };
  challenge: {
    caption: string;
    changeBtn: string;
    shareBtn: string;
    modalAria: string;
    modalTitle: string;
    modalDesc: string;
    placeholder: string;
    todayBtn: string;
    randomBtn: string;
    applyBtn: string;
    cancelBtn: string;
  };
  summary: {
    dialogAria: string;
    blitzTag: string;
    challengeTag: (seed: string) => string;
    newBest: string;
    subtitle: (materialName: string, bestScore: string) => string;
    poppedLabel: string;
    bestComboLabel: string;
    feverCountLabel: string;
    replayBtn: string;
    shareBtn: string;
  };
  callouts: {
    pulse: string;
    cross: string;
    pinched: string;
    squished: string;
    feverStart: string;
  };
  share: {
    title: string;
    summaryText: (score: string, bestCombo: number, seed: string) => string;
    inviteText: (seed: string) => string;
    toastShared: string;
    toastCopied: string;
    toastFallback: (seed: string) => string;
    toastLoadedSeed: (seed: string) => string;
    toastLoadedChallenge: (seed: string) => string;
  };
}

export const LOCALE_STRINGS: Record<Locale, LocaleStrings> = {
  zh: {
    htmlLang: 'zh-CN',
    pageTitle: '脆爆！CracklePop',
    brandTitle: '脆爆！',
    langSwitchLabel: 'EN',
    langSwitchAria: '切换为英文',
    materialsAria: '材质选择',
    modeAria: '模式切换',
    canvasAria: '脆爆解压互动盘面',
    soundOnTitle: '关闭音效',
    soundOffTitle: '开启音效',
    soundAria: '音效开关',
    hapticsOnTitle: '关闭震动',
    hapticsOffTitle: '开启震动',
    hapticsAria: '震动开关',
    restartTitle: '重开本局',
    restartAria: '重开本局',
    materialNames: {
      bubble: { name: '气泡膜', short: '气泡' },
      squish: { name: '软弹捏泡', short: '捏泡' },
      ice: { name: '碎冰块', short: '碎冰' },
      mech: { name: '机械轴', short: '轴体' },
      ceramic: { name: '脆釉糖', short: '脆陶' }
    },
    modes: {
      blitz: '45秒极速',
      zen: '无限解压',
      challenge: '同图挑战'
    },
    hud: {
      zenPopped: (n) => `已爆 ${n}`,
      zenTotalLabel: '累计解压',
      zenRefill: '一键满盘',
      bestScore: (s) => `最高 ${s}`,
      comboLit: (c) => `×${c} 连爆`,
      comboIdle: '连爆 ×0',
      feverLabel: '爽爆槽',
      feverActiveLabel: 'FEVER 2×',
      hintZenDefault: '点按或连续滑爆 · 捏完自动翻面',
      hintZenSquish: '按捏变形、拖动揉拉或双指挤压捏爆',
      hintReadyDefault: '轻点或划过任意凸起即刻开局',
      hintReadySquish: '按捏、快划或双指挤压泡泡即刻开局',
      hintFever: (sec) => `FEVER 狂热双倍 · ${sec}s`,
      hintPlayingDefault: '同色连爆 · 星泡与十字可清屏',
      hintPlayingSquish: '按捏蓄压加分 · 爆破激起邻泡弹性波'
    },
    challenge: {
      caption: '三端同图口令',
      changeBtn: '换图 / 输入',
      shareBtn: '分享同图',
      modalAria: '设置三端同图口令',
      modalTitle: '三端同图挑战',
      modalDesc: 'iOS、Android 与 Web 输入相同口令，将生成完全一致的 45 秒盘面序列。',
      placeholder: '例如 POP-7K4M',
      todayBtn: '今日同图',
      randomBtn: '随机新口令',
      applyBtn: '应用并开始',
      cancelBtn: '取消'
    },
    summary: {
      dialogAria: '本局战绩',
      blitzTag: '45秒极速冲刺',
      challengeTag: (seed) => `同图挑战 · ${seed}`,
      newBest: '新纪录',
      subtitle: (mat, best) => `${mat} · 最高纪录 ${best}`,
      poppedLabel: '爆破总数',
      bestComboLabel: '最高连爆',
      feverCountLabel: 'FEVER 次数',
      replayBtn: '再来一局',
      shareBtn: '分享同图战绩'
    },
    callouts: {
      pulse: '震波爆破!',
      cross: '十字贯通!',
      pinched: '双指捏爆!',
      squished: '捏爆!',
      feverStart: 'FEVER 狂暴解压!'
    },
    share: {
      title: '脆爆！CracklePop 三端同图挑战',
      summaryText: (score, combo, seed) =>
        `我在《脆爆！CracklePop》打出 ${score} 分（最高 ×${combo} 连爆）！三端同图口令：${seed}`,
      inviteText: (seed) => `来《脆爆！CracklePop》比一局 45 秒三端同图挑战！口令：${seed}`,
      toastShared: '已调起系统分享',
      toastCopied: '挑战口令已复制，发给好友即可同图对战',
      toastFallback: (seed) => `当前同图口令：${seed}`,
      toastLoadedSeed: (seed) => `已载入同图口令 ${seed}`,
      toastLoadedChallenge: (seed) => `已载入同图挑战 ${seed}`
    }
  },
  en: {
    htmlLang: 'en',
    pageTitle: 'CracklePop — Tactile Stress Relief',
    brandTitle: 'CracklePop',
    langSwitchLabel: '中',
    langSwitchAria: 'Switch to Chinese',
    materialsAria: 'Material theme',
    modeAria: 'Game mode',
    canvasAria: 'CracklePop tactile interactive board',
    soundOnTitle: 'Mute audio',
    soundOffTitle: 'Unmute audio',
    soundAria: 'Toggle audio',
    hapticsOnTitle: 'Disable haptics',
    hapticsOffTitle: 'Enable haptics',
    hapticsAria: 'Toggle haptics',
    restartTitle: 'Restart round',
    restartAria: 'Restart round',
    materialNames: {
      bubble: { name: 'Bubble Wrap', short: 'Bubble' },
      squish: { name: 'Soft Squish', short: 'Squish' },
      ice: { name: 'Frost Ice', short: 'Ice' },
      mech: { name: 'Mech Keys', short: 'Mech' },
      ceramic: { name: 'Sugar Glaze', short: 'Glaze' }
    },
    modes: {
      blitz: '45s Blitz',
      zen: 'Endless Zen',
      challenge: 'Seed Race'
    },
    hud: {
      zenPopped: (n) => `Popped ${n}`,
      zenTotalLabel: 'Total popped',
      zenRefill: 'Refill sheet',
      bestScore: (s) => `Best ${s}`,
      comboLit: (c) => `×${c} Combo`,
      comboIdle: 'Combo ×0',
      feverLabel: 'FEVER',
      feverActiveLabel: 'FEVER 2×',
      hintZenDefault: 'Tap or swipe freely · auto-refills when cleared',
      hintZenSquish: 'Press, knead, or pinch with two fingers to deform & pop',
      hintReadyDefault: 'Tap or swipe any pod to start immediately',
      hintReadySquish: 'Squish, swipe, or two-finger pinch to start',
      hintFever: (sec) => `FEVER 2× Overdrive · ${sec}s`,
      hintPlayingDefault: 'Match colors for chains · clear waves with star & cross',
      hintPlayingSquish: 'Hold to squish for bonus · pops ripple nearby bubbles'
    },
    challenge: {
      caption: 'Cross-Platform Seed',
      changeBtn: 'Change',
      shareBtn: 'Share',
      modalAria: 'Set cross-platform seed code',
      modalTitle: 'Cross-Platform Seed Race',
      modalDesc: 'Enter the same code on iOS, Android, or Web to play the exact same 45-second board.',
      placeholder: 'e.g. POP-7K4M',
      todayBtn: "Today's Seed",
      randomBtn: 'Random Code',
      applyBtn: 'Apply & Play',
      cancelBtn: 'Cancel'
    },
    summary: {
      dialogAria: 'Round summary',
      blitzTag: '45s Blitz',
      challengeTag: (seed) => `Seed Race · ${seed}`,
      newBest: 'NEW BEST',
      subtitle: (mat, best) => `${mat} · Best ${best}`,
      poppedLabel: 'Popped',
      bestComboLabel: 'Max Combo',
      feverCountLabel: 'Fevers',
      replayBtn: 'Play Again',
      shareBtn: 'Share Score & Seed'
    },
    callouts: {
      pulse: 'SHOCKWAVE!',
      cross: 'CROSS BLAST!',
      pinched: 'PINCH POP!',
      squished: 'SQUISHED!',
      feverStart: 'FEVER 2×!'
    },
    share: {
      title: 'CracklePop Cross-Platform Seed Race',
      summaryText: (score, combo, seed) =>
        `I scored ${score} (max ×${combo} combo) in CracklePop! Try the same board with seed: ${seed}`,
      inviteText: (seed) => `Race me on the exact same 45s CracklePop board! Seed: ${seed}`,
      toastShared: 'Share sheet opened',
      toastCopied: 'Seed copied — share with friends to race the same board',
      toastFallback: (seed) => `Seed code: ${seed}`,
      toastLoadedSeed: (seed) => `Loaded seed ${seed}`,
      toastLoadedChallenge: (seed) => `Seed race loaded: ${seed}`
    }
  }
};

export function getStrings(locale: Locale): LocaleStrings {
  return LOCALE_STRINGS[locale];
}

export function detectInitialLocale(preferredLanguages?: readonly string[]): Locale {
  const langs =
    preferredLanguages ??
    (typeof navigator !== 'undefined'
      ? navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language]
      : ['zh-CN']);

  const first = (langs[0] || '').toLowerCase();
  return first.startsWith('zh') ? 'zh' : 'en';
}

export function isValidLocale(value: unknown): value is Locale {
  return value === 'zh' || value === 'en';
}
