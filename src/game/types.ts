export type PupId = 'chase' | 'marshall' | 'skye' | 'rubble' | 'rocky' | 'zuma';

export type GameMode = 'pup' | 'arcade' | 'coop' | 'versus';

export type LightingTheme = 'day' | 'sunset' | 'neon';

export type BallSkinId = 'chrome' | 'gold' | 'rainbow' | 'fire' | 'siren' | 'star';

export type MissionType = 'chickaletta' | 'kitties' | 'lighthouse' | 'airlift';

export interface PupDefinition {
  id: PupId;
  name: string;
  color: string;
  secondaryColor: string;
  accentHex: number;
  secondaryHex: number;
  powerIcon: 'siren' | 'flame' | 'copter' | 'shield' | 'recycle' | 'wave';
  powerEmoji: string;
  powerColor: string;
  /** Table station position (x, z) for the animated 3D puppy figure */
  station: { x: number; z: number; rotY: number };
}

export interface MissionState {
  type: MissionType;
  progress: number;
  target: number;
  color: string;
  targetZone: 'ramp' | 'targets' | 'bumpers' | 'spinner';
}

export interface BadgeDefinition {
  id: string;
  icon: string;
  color: string;
  accent: string;
  unlockSkin?: BallSkinId;
}

export interface BallSkinDefinition {
  id: BallSkinId;
  color: string;
  accent: string;
  badgeRequired?: string;
}

export interface SavedProgress {
  unlockedBadges: string[];
  selectedSkin: BallSkinId;
  bestScore: number;
  totalRescues: number;
  totalBumperHits: number;
  pupsPlayed: PupId[];
}

export interface BallEntity {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  /** Angular velocity (spin / English in rad/s) for authentic curved & rubber rebounds */
  spin: number;
  radius: number;
  inShooterLane: boolean;
  onRamp: boolean;
  rampT: number;
  inScoopTimer: number;
  stuckTimer: number;
  trail: Array<{ x: number; y: number; z: number }>;
}

export interface BumperState {
  id: number;
  x: number;
  z: number;
  radius: number;
  colorHex: number;
  pupId: PupId;
  hitFlash: number;
}

export interface RubberPostState {
  id: number;
  x: number;
  z: number;
  radius: number;
  restitution: number;
  colorHex: number;
  isKicker?: boolean;
  hitFlash: number;
}

export interface StandupTargetState {
  id: number;
  x: number;
  z: number;
  lit: boolean;
  hitFlash: number;
}

export interface DropTargetState {
  id: number;
  x: number;
  z: number;
  nx: number;
  nz: number;
  down: boolean;
  hitFlash: number;
}

export interface RolloverState {
  id: number;
  x: number;
  z: number;
  lit: boolean;
  skillShot: boolean;
  cooldown: number;
}

export interface PhysicsEvent {
  type:
    | 'flipper_up'
    | 'flipper_down'
    | 'bumper'
    | 'rubber_post'
    | 'slingshot'
    | 'plunger_launch'
    | 'drop_target'
    | 'drop_bank_clear'
    | 'standup_target'
    | 'standup_bank_clear'
    | 'ramp_enter'
    | 'ramp_complete'
    | 'spinner'
    | 'rollover'
    | 'skill_shot'
    | 'rollover_complete'
    | 'scoop_capture'
    | 'scoop_eject'
    | 'whirlpool_boost'
    | 'kickback'
    | 'center_save'
    | 'nudge'
    | 'wall_hit'
    | 'ball_drain';
  x: number;
  z: number;
  intensity?: number;
  index?: number;
  pupId?: PupId;
  ballId?: number;
}

export interface GameHUDState {
  phase: 'menu' | 'playing' | 'gameover';
  mode: GameMode;
  lighting: LightingTheme;
  activePlayer: 0 | 1;
  playerPups: [PupId, PupId];
  scores: [number, number];
  ballsLeft: number;
  maxBalls: number;
  multiplier: number;
  powerCharge: number; // 0..100
  powerActiveTimer: number; // seconds left
  ballSaveTimer: number; // seconds left
  multiballActive: boolean;
  ballCount: number;
  ballWaitingInPlunger: boolean;
  plungerPull: number; // 0..1
  mission: MissionState;
  rescuesCompleted: number;
  celebration: null | {
    kind: 'rescue' | 'multiball' | 'power' | 'save' | 'badge' | 'mystery' | 'skill';
    color: string;
    pupId?: PupId;
    missionType?: MissionType;
    badgeId?: string;
    emoji?: string;
    key: number;
  };
  newlyUnlockedBadges: string[];
  skin: BallSkinId;
}
