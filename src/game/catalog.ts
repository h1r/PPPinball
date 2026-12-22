import type {
  BadgeDefinition,
  BallSkinDefinition,
  BallSkinId,
  MissionState,
  MissionType,
  PupDefinition,
  PupId,
  SavedProgress,
} from './types';

export const PUPS: PupDefinition[] = [
  {
    id: 'chase',
    name: 'Chase',
    color: '#1d6bff',
    secondaryColor: '#ffd43b',
    accentHex: 0x1d6bff,
    secondaryHex: 0xffd43b,
    powerIcon: 'siren',
    powerEmoji: '🚨',
    powerColor: '#3b82f6',
    station: { x: -13.2, z: -8.5, rotY: 0.7 },
  },
  {
    id: 'marshall',
    name: 'Marshall',
    color: '#ff384c',
    secondaryColor: '#ffffff',
    accentHex: 0xff384c,
    secondaryHex: 0xffffff,
    powerIcon: 'flame',
    powerEmoji: '💦',
    powerColor: '#ff4d4f',
    station: { x: 13.0, z: -8.5, rotY: -0.7 },
  },
  {
    id: 'skye',
    name: 'Skye',
    color: '#ff5eb8',
    secondaryColor: '#fff176',
    accentHex: 0xff5eb8,
    secondaryHex: 0xfff176,
    powerIcon: 'copter',
    powerEmoji: '🚁',
    powerColor: '#f472b6',
    station: { x: 13.0, z: -1.5, rotY: -1.2 },
  },
  {
    id: 'rubble',
    name: 'Rubble',
    color: '#ffb800',
    secondaryColor: '#3b2f2f',
    accentHex: 0xffb800,
    secondaryHex: 0x3b2f2f,
    powerIcon: 'shield',
    powerEmoji: '🚧',
    powerColor: '#facc15',
    station: { x: -13.2, z: 4.5, rotY: 1.1 },
  },
  {
    id: 'rocky',
    name: 'Rocky',
    color: '#22c55e',
    secondaryColor: '#fb923c',
    accentHex: 0x22c55e,
    secondaryHex: 0xfb923c,
    powerIcon: 'recycle',
    powerEmoji: '♻️',
    powerColor: '#22c55e',
    station: { x: -13.2, z: -2.0, rotY: 1.0 },
  },
  {
    id: 'zuma',
    name: 'Zuma',
    color: '#ff7a18',
    secondaryColor: '#38bdf8',
    accentHex: 0xff7a18,
    secondaryHex: 0x38bdf8,
    powerIcon: 'wave',
    powerEmoji: '🌊',
    powerColor: '#fb923c',
    station: { x: 13.0, z: 5.0, rotY: -1.1 },
  },
];

export const PUP_MAP: Record<PupId, PupDefinition> = PUPS.reduce(
  (acc, pup) => {
    acc[pup.id] = pup;
    return acc;
  },
  {} as Record<PupId, PupDefinition>
);

export const MISSIONS: Array<{
  type: MissionType;
  target: number;
  color: string;
  targetZone: MissionState['targetZone'];
}> = [
  { type: 'lighthouse', target: 5, color: '#ff4d4f', targetZone: 'bumpers' },
  { type: 'chickaletta', target: 2, color: '#fbbf24', targetZone: 'ramp' },
  { type: 'kitties', target: 3, color: '#a855f7', targetZone: 'targets' },
  { type: 'airlift', target: 7, color: '#ff5eb8', targetZone: 'spinner' },
];

export function createMission(index: number): MissionState {
  const m = MISSIONS[index % MISSIONS.length];
  return {
    type: m.type,
    progress: 0,
    target: m.target,
    color: m.color,
    targetZone: m.targetZone,
  };
}

export const BADGES: BadgeDefinition[] = [
  { id: 'first_launch', icon: 'paw', color: '#3b82f6', accent: '#93c5fd' },
  { id: 'bumper_party', icon: 'sparkle', color: '#ef4444', accent: '#fca5a5', unlockSkin: 'fire' },
  { id: 'lookout_slide', icon: 'tower', color: '#f59e0b', accent: '#fde68a', unlockSkin: 'gold' },
  { id: 'first_rescue', icon: 'chick', color: '#ec4899', accent: '#fbcfe8', unlockSkin: 'star' },
  { id: 'multiball_hero', icon: 'balls', color: '#8b5cf6', accent: '#ddd6fe', unlockSkin: 'rainbow' },
  { id: 'pup_power', icon: 'bolt', color: '#06b6d4', accent: '#a5f3fc', unlockSkin: 'siren' },
  { id: 'kitty_catcher', icon: 'cat', color: '#a855f7', accent: '#e9d5ff' },
  { id: 'sky_spinner', icon: 'copter', color: '#f472b6', accent: '#fce7f3' },
  { id: 'paw_lanes', icon: 'star3', color: '#22c55e', accent: '#bbf7d0' },
  { id: 'super_rescuer', icon: 'crown', color: '#eab308', accent: '#fef08a' },
  { id: 'night_party', icon: 'moon', color: '#6366f1', accent: '#c7d2fe' },
  { id: 'full_squad', icon: 'heart', color: '#f97316', accent: '#fed7aa' },
];

export const BALL_SKINS: BallSkinDefinition[] = [
  { id: 'chrome', color: '#e2e8f0', accent: '#94a3b8' },
  { id: 'gold', color: '#fbbf24', accent: '#fef08a', badgeRequired: 'lookout_slide' },
  { id: 'fire', color: '#ff4500', accent: '#fde047', badgeRequired: 'bumper_party' },
  { id: 'star', color: '#ff5eb8', accent: '#ffffff', badgeRequired: 'first_rescue' },
  { id: 'siren', color: '#2563eb', accent: '#ef4444', badgeRequired: 'pup_power' },
  { id: 'rainbow', color: '#a855f7', accent: '#22d3ee', badgeRequired: 'multiball_hero' },
];

const STORAGE_KEY = 'paw_patrol_3d_pinball_save_v1';

export function loadProgress(): SavedProgress {
  const fallback: SavedProgress = {
    unlockedBadges: [],
    selectedSkin: 'chrome',
    bestScore: 0,
    totalRescues: 0,
    totalBumperHits: 0,
    pupsPlayed: [],
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    return {
      unlockedBadges: Array.isArray(parsed.unlockedBadges) ? parsed.unlockedBadges : [],
      selectedSkin: parsed.selectedSkin || 'chrome',
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      totalRescues: typeof parsed.totalRescues === 'number' ? parsed.totalRescues : 0,
      totalBumperHits: typeof parsed.totalBumperHits === 'number' ? parsed.totalBumperHits : 0,
      pupsPlayed: Array.isArray(parsed.pupsPlayed) ? parsed.pupsPlayed : [],
    };
  } catch {
    return fallback;
  }
}

export function saveProgress(progress: SavedProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function isSkinUnlocked(skinId: BallSkinId, unlockedBadges: string[]): boolean {
  const skin = BALL_SKINS.find((s) => s.id === skinId);
  if (!skin || !skin.badgeRequired) return true;
  return unlockedBadges.includes(skin.badgeRequired);
}
