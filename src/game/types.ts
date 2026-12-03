export type Locale = 'zh' | 'en';

export type MaterialId = 'bubble' | 'squish' | 'ice' | 'mech' | 'ceramic';

export type GameMode = 'blitz' | 'zen' | 'challenge';

export type PodKind = 'normal' | 'pulse' | 'cross' | 'golden';

export type PodState = 'flat' | 'inflated';

export type RoundPhase = 'ready' | 'playing' | 'finished';

export interface Pod {
  index: number;
  row: number;
  col: number;
  state: PodState;
  kind: PodKind;
  colorIndex: number;
  elevation: number;
  elevationVel: number;
  scale: number;
  scaleVel: number;
  flash: number;
  wobblePhase: number;
  // Soft-body physical deformation state (used heavily by 'squish' material)
  deformX: number;
  deformY: number;
  deformVx: number;
  deformVy: number;
  squeeze: number;
  squeezeVel: number;
  squeezeAngle: number;
  jiggle: number;
  jiggleVel: number;
  pressure: number;
  isPressed: boolean;
}

export type ParticleShape = 'bubble' | 'droplet' | 'shard' | 'spark' | 'crumb' | 'ring';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  size: number;
  rotation: number;
  vRot: number;
  life: number;
  maxLife: number;
  color: string;
  highlight: string;
  shape: ParticleShape;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

export interface BeamFlash {
  orientation: 'row' | 'col';
  gridIndex: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface TrailPoint {
  x: number;
  y: number;
  age: number;
}

export interface ScheduledPop {
  delayMs: number;
  podIndex: number;
  chainDepth: number;
  sourceKind: 'chain' | 'pulse' | 'cross';
}

export type FeedbackEvent =
  | { type: 'pop'; combo: number; chainDepth: number; fever: boolean; podIndex: number }
  | { type: 'squish'; pressure: number; podIndex: number }
  | { type: 'pulse'; combo: number; podIndex: number }
  | { type: 'cross'; combo: number; podIndex: number }
  | { type: 'fever_start' }
  | { type: 'fever_end' }
  | { type: 'refill'; count: number }
  | { type: 'round_end'; score: number; bestCombo: number; poppedCount: number; isNewBest: boolean };

export interface RoundSummary {
  mode: GameMode;
  score: number;
  bestScore: number;
  isNewBest: boolean;
  poppedCount: number;
  bestCombo: number;
  feverCount: number;
  seedCode: string;
  material: MaterialId;
}

export interface HudSnapshot {
  mode: GameMode;
  phase: RoundPhase;
  material: MaterialId;
  score: number;
  bestScore: number;
  combo: number;
  bestCombo: number;
  poppedCount: number;
  zenTotalPopped: number;
  timeLeftMs: number;
  totalTimeMs: number;
  feverProgress: number;
  feverActive: boolean;
  feverTimeLeftMs: number;
  seedCode: string;
}

export interface MaterialPalette {
  id: MaterialId;
  name: string;
  shortName: string;
  tagline: string;
  isDark: boolean;
  pageBg: string;
  surfaceBg: string;
  surfaceBorder: string;
  trayOuter: string;
  trayInner: string;
  trayWell: string;
  trayWellBorder: string;
  inkPrimary: string;
  inkSecondary: string;
  accent: string;
  feverStart: string;
  feverEnd: string;
  podColors: [string, string, string, string];
  podHighlights: [string, string, string, string];
  podShadows: [string, string, string, string];
  goldenColor: string;
  goldenHighlight: string;
  goldenShadow: string;
  trailColor: string;
}
