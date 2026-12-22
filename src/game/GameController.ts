import { AudioEngine } from '../audio/AudioEngine';
import { BADGES, createMission, loadProgress, PUP_MAP, saveProgress } from './catalog';
import { PinballPhysics, PLAYFIELD_CX, SCOOP_POS } from './physics';
import { PinballScene3D } from './Scene3D';
import type {
  BallSkinId,
  GameHUDState,
  GameMode,
  LightingTheme,
  PhysicsEvent,
  PupId,
  SavedProgress,
} from './types';

export class GameController {
  public physics: PinballPhysics;
  public scene3d: PinballScene3D;
  public audio: AudioEngine;
  public progress: SavedProgress;

  private hud: GameHUDState;
  private onHudChange: (state: GameHUDState) => void;
  private onProgressChange: (progress: SavedProgress) => void;

  private rafId = 0;
  private lastTime = 0;
  private missionIndex = 0;
  private celebrationTimer = 0;
  private celebrationKey = 1;
  private gamepadPrev = { left: false, right: false, launch: false, power: false };
  private hudEmitAccum = 0;
  private plungerAutoTimer = 0;
  private powerAutoFireTimer = 0;

  constructor(
    container: HTMLElement,
    onHudChange: (state: GameHUDState) => void,
    onProgressChange: (progress: SavedProgress) => void
  ) {
    this.onHudChange = onHudChange;
    this.onProgressChange = onProgressChange;
    this.progress = loadProgress();

    this.physics = new PinballPhysics();
    this.scene3d = new PinballScene3D(container, this.physics);
    this.audio = new AudioEngine();

    this.scene3d.setBallSkin(this.progress.selectedSkin);

    this.hud = {
      phase: 'menu',
      mode: 'pup',
      lighting: 'day',
      activePlayer: 0,
      playerPups: ['chase', 'skye'],
      scores: [0, 0],
      ballsLeft: 3,
      maxBalls: 3,
      multiplier: 1,
      powerCharge: 55,
      powerActiveTimer: 0,
      ballSaveTimer: 0,
      multiballActive: false,
      ballCount: 0,
      ballWaitingInPlunger: false,
      plungerPull: 0,
      mission: createMission(0),
      rescuesCompleted: 0,
      celebration: null,
      newlyUnlockedBadges: [],
      skin: this.progress.selectedSkin,
    };

    this.applyActivePupTheme(this.hud.playerPups[0]);
    this.emitHud();
    this.onProgressChange({ ...this.progress });

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  public getHud(): GameHUDState {
    return { ...this.hud };
  }

  public unlockAudio(): void {
    void this.audio.unlock();
  }

  private applyActivePupTheme(pupId: PupId): void {
    this.physics.activePup = pupId;
    this.scene3d.setActivePup(pupId);
    this.syncDifficultyAssists();
  }

  public selectPup(playerIdx: 0 | 1, pupId: PupId): void {
    void this.audio.unlock();
    this.hud.playerPups[playerIdx] = pupId;
    if (playerIdx === this.hud.activePlayer) {
      this.applyActivePupTheme(pupId);
      const pup = PUP_MAP[pupId];
      this.scene3d.spawnBurst(PLAYFIELD_CX, -4, pup.accentHex, 18, 2.2);
    } else {
      this.scene3d.triggerPupCheer(pupId);
    }
    this.audio.play('pup-bark', { gain: 0.78, rate: 0.94 + Math.random() * 0.16 });
    this.emitHud();
  }

  public setMode(mode: GameMode): void {
    void this.audio.unlock();
    this.hud.mode = mode;
    this.physics.mode = mode;
    this.syncDifficultyAssists();
    this.audio.play('drop-target', { gain: 0.55 });
    this.emitHud();
  }

  public cycleLighting(): void {
    void this.audio.unlock();
    const order: LightingTheme[] = ['day', 'sunset', 'neon'];
    const next = order[(order.indexOf(this.hud.lighting) + 1) % order.length];
    this.hud.lighting = next;
    this.scene3d.applyLighting(next);
    if (next === 'neon') {
      this.unlockBadge('night_party');
    }
    this.audio.play('bumper-3', { gain: 0.5 });
    this.emitHud();
  }

  public setBallSkin(skin: BallSkinId): void {
    void this.audio.unlock();
    this.progress.selectedSkin = skin;
    this.hud.skin = skin;
    this.scene3d.setBallSkin(skin);
    saveProgress(this.progress);
    this.onProgressChange({ ...this.progress });
    this.audio.play('badge-unlock', { gain: 0.6 });
    this.emitHud();
  }

  public startGame(): void {
    void this.audio.unlock();
    const activePup = this.hud.playerPups[0];
    this.physics.balls = [];
    this.physics.resetTableElements();
    this.physics.mode = this.hud.mode;

    this.missionIndex = 0;
    this.hud.phase = 'playing';
    this.hud.activePlayer = 0;
    this.hud.scores = [0, 0];
    this.hud.maxBalls = this.hud.mode === 'versus' ? 6 : 3;
    this.hud.ballsLeft = this.hud.maxBalls;
    this.hud.multiplier = 1;
    this.hud.powerCharge = 60; // Starts over half charged so kids see their Pup's Power quickly!
    this.hud.powerActiveTimer = 0;
    this.hud.rescuesCompleted = 0;
    this.hud.mission = createMission(0);
    this.hud.newlyUnlockedBadges = [];
    this.hud.celebration = null;
    this.powerAutoFireTimer = 0;
    this.scene3d.setPowerActiveVisual(false);

    this.recordPupPlayed(activePup);
    this.applyActivePupTheme(activePup);
    this.spawnNextBall(true);

    this.audio.play('pup-bark', { gain: 0.85 });
    this.audio.setHeroIntensity(0.2);
    this.emitHud();
  }

  public returnToMenu(): void {
    this.hud.phase = 'menu';
    this.physics.balls = [];
    this.physics.setLeftFlipper(false);
    this.physics.setRightFlipper(false);
    this.scene3d.setPowerActiveVisual(false);
    this.audio.setRollSpeed(0);
    this.audio.setHeroIntensity(0);
    this.emitHud();
  }

  public setLeftFlipper(pressed: boolean): void {
    if (this.hud.phase !== 'playing') return;
    void this.audio.unlock();
    const events: PhysicsEvent[] = [];
    this.physics.setLeftFlipper(pressed, events);
    this.handleEvents(events);
  }

  public setRightFlipper(pressed: boolean): void {
    if (this.hud.phase !== 'playing') return;
    void this.audio.unlock();
    const events: PhysicsEvent[] = [];
    this.physics.setRightFlipper(pressed, events);
    this.handleEvents(events);
  }

  public nudgeTable(dirX = 0): void {
    if (this.hud.phase !== 'playing') return;
    void this.audio.unlock();
    const events: PhysicsEvent[] = [];
    if (this.physics.nudgeTable(dirX, events)) {
      this.scene3d.triggerNudge(dirX);
      this.handleEvents(events);
    }
  }

  public beginPlungerCharge(): void {
    if (this.hud.phase !== 'playing') return;
    void this.audio.unlock();
    this.physics.plungerCharging = true;
  }

  public releasePlunger(instantTap = false): void {
    if (this.hud.phase !== 'playing') return;
    void this.audio.unlock();
    // If held, use exact spring pull; if quick-tapped, vary organically across 0.68..0.98!
    const heldPull = this.physics.plungerPull;
    const power =
      heldPull > 0.16
        ? Math.max(0.56, heldPull)
        : instantTap
        ? 0.68 + Math.random() * 0.3
        : 0.72 + Math.random() * 0.25;
    const events: PhysicsEvent[] = [];
    const launched = this.physics.launchPlunger(power, events);
    if (launched) {
      this.plungerAutoTimer = 0;
      const activePup = this.hud.playerPups[this.hud.activePlayer];
      const baseSave = this.hud.mode === 'arcade' ? 7 : 15;
      // Skye passive perk: +50% longer Ball Save!
      this.hud.ballSaveTimer = activePup === 'skye' ? Math.round(baseSave * 1.5) : baseSave;
      this.unlockBadge('first_launch');
      this.handleEvents(events);
    }
  }

  public activatePupPower(): void {
    if (this.hud.phase !== 'playing' || this.hud.powerCharge < 100) return;
    void this.audio.unlock();
    const pupId = this.hud.playerPups[this.hud.activePlayer];
    const pup = PUP_MAP[pupId];

    this.hud.powerCharge = 0;
    this.powerAutoFireTimer = 0;
    this.hud.powerActiveTimer = 14;
    this.scene3d.setPowerActiveVisual(true);
    this.scene3d.triggerPupCheer(pupId);
    this.scene3d.spawnBurst(PLAYFIELD_CX, 0, pup.accentHex, 30, 2.2);
    this.scene3d.spawnShockwave(PLAYFIELD_CX, 0, pup.accentHex, 7.5);
    this.scene3d.triggerShake(0.5, 0.28);

    this.audio.play('power-activate', { gain: 0.95 });
    this.audio.play('pup-bark', { gain: 0.85 });
    this.audio.setHeroIntensity(0.95);

    this.showCelebration({ kind: 'power', color: pup.color, pupId, emoji: `${pup.powerEmoji}⚡🌟` });
    this.unlockBadge('pup_power');

    // UNMISTAKABLE, HUGE PUP-SPECIFIC POWERS!
    if (pupId === 'marshall') {
      // Water Cannon Multiball: 2 extra balls + cyan water geysers!
      this.scene3d.spawnBurst(-4.2, -7.1, 0x38bdf8, 22, 2.0);
      this.scene3d.spawnBurst(2.1, -7.1, 0x38bdf8, 22, 2.0);
      this.spawnMultiball(2);
    } else if (pupId === 'skye') {
      // Helicopter Air-Drop: Skye flies across + drops Rescue Ball + 18s Shield!
      this.hud.ballSaveTimer = Math.max(this.hud.ballSaveTimer, 18);
      this.scene3d.triggerSkyeHelicopter();
      this.spawnMultiball(1);
    } else if (pupId === 'rubble') {
      // Mega Bulldozer Shield + Earthquake Smash of ALL targets!
      this.physics.centerSaverActive = true;
      this.physics.centerSaverRadius = 1.35;
      this.hud.multiplier = Math.min(6, this.hud.multiplier + 1);
      this.scene3d.triggerShake(0.85, 0.45);
      const smashEvents: PhysicsEvent[] = [];
      this.physics.smashAllTargets(smashEvents);
      this.handleEvents(smashEvents);
    } else if (pupId === 'chase') {
      // Police Siren Strobe + Glowing Ramp Tractor Beam + 3x Score Turbo!
      this.physics.sirenMagnetActive = true;
      this.hud.multiplier = Math.min(6, this.hud.multiplier + 3);
      this.scene3d.spawnBurst(-7.8, -9.6, 0x38bdf8, 26, 1.8);
    } else if (pupId === 'rocky') {
      // Super Emerald Outlane Forcefields + Instant Mystery Bonus + Recycled Extra Ball!
      this.physics.outlaneKickbackActive = true;
      this.physics.superRecycleActive = true;
      this.addScore(1000);
      this.spawnMultiball(1);
    } else if (pupId === 'zuma') {
      // Tidal Wave Hyper-Bumpers & Turbo Rainbow Whirlpool!
      this.physics.waveBoostActive = true;
      this.hud.multiplier = Math.min(6, this.hud.multiplier + 2);
      this.scene3d.spawnShockwave(PLAYFIELD_CX, 4.1, 0x22d3ee, 7.5);
    }

    this.syncDifficultyAssists();
    this.emitHud();
  }

  private awardScoopMystery(): void {
    const roll = Math.random();
    if (roll < 0.34 && this.physics.balls.length < 3) {
      // Instant Extra Ball!
      this.spawnMultiball(1);
      this.showCelebration({ kind: 'mystery', color: '#8b5cf6', emoji: '🎁🔮✨' });
    } else if (roll < 0.67 && this.hud.powerCharge < 100) {
      // Instant Full Pup Power!
      this.hud.powerCharge = 100;
      this.audio.play('power-activate', { gain: 0.78 });
      this.showCelebration({ kind: 'mystery', color: '#06b6d4', emoji: '🎁⚡🐾' });
    } else {
      // Giant Mystery Star Jackpot + Mission boost!
      this.addScore(1200);
      this.advanceMission(this.hud.mission.targetZone, 1);
      this.showCelebration({ kind: 'mystery', color: '#f59e0b', emoji: '🎁⭐🎉' });
    }
  }

  private spawnMultiball(extraCount: number): void {
    const toSpawn = Math.min(extraCount, Math.max(0, 4 - this.physics.balls.length));
    for (let i = 0; i < toSpawn; i++) {
      this.physics.spawnExtraBall(PLAYFIELD_CX + (i - 0.5) * 2.2, -11.5);
    }
    if (this.physics.balls.length >= 2) {
      this.hud.multiballActive = true;
      this.hud.ballSaveTimer = Math.max(this.hud.ballSaveTimer, 10);
      this.audio.play('multiball-horn', { gain: 0.92 });
      this.audio.setHeroIntensity(1.0);
      this.scene3d.spawnFireworks();
      this.unlockBadge('multiball_hero');
    }
  }

  private spawnNextBall(fresh = false): void {
    this.physics.spawnBallInPlunger();
    this.plungerAutoTimer = 0;
    if (!fresh) {
      this.hud.ballSaveTimer = 0;
    }
    this.syncDifficultyAssists();
  }

  private syncDifficultyAssists(): void {
    const isKidFriendly = this.hud.mode === 'pup' || this.hud.mode === 'coop';
    const pupId = this.hud.playerPups[this.hud.activePlayer];
    const powerOn = this.hud.powerActiveTimer > 0;

    // Rubble ALWAYS brings his Bulldozer Center Shield (bigger in Pup mode, huge during Power!)
    this.physics.centerSaverActive = isKidFriendly || pupId === 'rubble';
    this.physics.centerSaverRadius =
      powerOn && pupId === 'rubble'
        ? 1.35
        : pupId === 'rubble'
        ? 1.05
        : 0.82;

    // Rocky ALWAYS brings his Emerald Outlane Recycle Springs (even in PRO mode!)
    this.physics.outlaneKickbackActive = isKidFriendly || pupId === 'rocky';
    this.physics.superRecycleActive = powerOn && pupId === 'rocky';
    this.physics.sirenMagnetActive = powerOn && pupId === 'chase';
    this.physics.waveBoostActive = powerOn && pupId === 'zuma';
  }

  private addScore(points: number): void {
    const p = this.hud.activePlayer;
    this.hud.scores[p] += Math.round(points * this.hud.multiplier);
    const total = this.hud.scores[p];
    if (total > this.progress.bestScore) {
      this.progress.bestScore = total;
      saveProgress(this.progress);
      this.onProgressChange({ ...this.progress });
    }
  }

  private addPowerCharge(amount: number): void {
    if (this.hud.powerActiveTimer > 0) return;
    const prev = this.hud.powerCharge;
    // Fast, gratifying charge rate so kids trigger Pup Power frequently!
    this.hud.powerCharge = Math.min(100, this.hud.powerCharge + amount * 1.45);
    if (prev < 100 && this.hud.powerCharge >= 100) {
      this.powerAutoFireTimer = 0;
      this.audio.play('pup-bark', { gain: 0.78, rate: 1.12 });
      this.scene3d.triggerPupCheer(this.hud.playerPups[this.hud.activePlayer]);
    }
  }

  private advanceMission(zone: 'ramp' | 'targets' | 'bumpers' | 'spinner', amount = 1): void {
    if (this.hud.mission.targetZone !== zone) return;
    this.hud.mission.progress = Math.min(this.hud.mission.target, this.hud.mission.progress + amount);
    if (this.hud.mission.progress >= this.hud.mission.target) {
      const completedType = this.hud.mission.type;
      this.hud.rescuesCompleted += 1;
      this.progress.totalRescues += 1;
      saveProgress(this.progress);
      this.onProgressChange({ ...this.progress });

      this.addScore(1500);
      this.addPowerCharge(35);
      this.audio.play('rescue-fanfare', { gain: 0.95 });
      this.scene3d.spawnFireworks();
      this.scene3d.triggerAllPupsCheer();
      this.scene3d.triggerShake(0.55, 0.3);

      this.showCelebration({
        kind: 'rescue',
        color: this.hud.mission.color,
        missionType: completedType,
      });

      this.unlockBadge('first_rescue');
      if (this.progress.totalRescues >= 3) {
        this.unlockBadge('super_rescuer');
      }

      this.spawnMultiball(2);

      this.missionIndex += 1;
      this.hud.mission = createMission(this.missionIndex);
    }
  }

  private unlockBadge(badgeId: string): void {
    if (this.progress.unlockedBadges.includes(badgeId)) return;
    if (!BADGES.some((b) => b.id === badgeId)) return;
    this.progress.unlockedBadges.push(badgeId);
    this.hud.newlyUnlockedBadges.push(badgeId);
    saveProgress(this.progress);
    this.onProgressChange({ ...this.progress });
    this.audio.play('badge-unlock', { gain: 0.85 });
    const def = BADGES.find((b) => b.id === badgeId)!;
    if (!this.hud.celebration) {
      this.showCelebration({ kind: 'badge', color: def.color, badgeId });
    }
  }

  private recordPupPlayed(pupId: PupId): void {
    if (!this.progress.pupsPlayed.includes(pupId)) {
      this.progress.pupsPlayed.push(pupId);
      saveProgress(this.progress);
      this.onProgressChange({ ...this.progress });
      if (this.progress.pupsPlayed.length >= 6) {
        this.unlockBadge('full_squad');
      }
    }
  }

  private showCelebration(c: Omit<NonNullable<GameHUDState['celebration']>, 'key'>): void {
    this.celebrationKey += 1;
    this.hud.celebration = { ...c, key: this.celebrationKey };
    this.celebrationTimer = 2.4;
    this.emitHud();
  }

  private handleEvents(events: PhysicsEvent[]): void {
    const activePup = this.hud.playerPups[this.hud.activePlayer];

    for (const ev of events) {
      const pan = Math.max(-0.85, Math.min(0.85, ev.x / 11.5));

      switch (ev.type) {
        case 'flipper_up':
          this.audio.play('flipper-up', { pan, gain: 0.88 });
          break;
        case 'flipper_down':
          this.audio.play('flipper-down', { pan, gain: 0.65 });
          break;
        case 'plunger_launch':
          this.audio.play('plunger-launch', { pan: 0.5, gain: 0.92 });
          this.scene3d.spawnBurst(ev.x, ev.z - 1.5, 0xfacc15, 10, 0.8);
          break;
        case 'nudge':
          this.audio.play('flipper-down', { pan: 0, gain: 0.85, rate: 0.72 });
          break;
        case 'bumper': {
          this.audio.playBumper(pan, ev.intensity ?? 1);
          const color = ev.pupId ? PUP_MAP[ev.pupId].accentHex : 0xfacc15;
          this.scene3d.spawnBurst(ev.x, ev.z, color, 10, 1.3);
          // Marshall passive perk: cyan water splashes + double bumper rescue progress!
          if (activePup === 'marshall') {
            this.scene3d.spawnBurst(ev.x, ev.z, 0x38bdf8, 8, 1.6);
          }
          // Zuma passive/active: extra aqua wave shockwave!
          if (activePup === 'zuma' || this.physics.waveBoostActive) {
            this.scene3d.spawnShockwave(ev.x, ev.z, 0x22d3ee, 4.2);
          } else {
            this.scene3d.spawnShockwave(ev.x, ev.z, color, 2.8);
          }
          this.scene3d.triggerShake(0.22, 0.12);
          if (ev.pupId) this.scene3d.triggerPupCheer(ev.pupId);
          this.addScore(activePup === 'zuma' ? 210 : 150);
          this.addPowerCharge(8);
          this.advanceMission('bumpers', activePup === 'marshall' ? 2 : 1);
          this.progress.totalBumperHits += 1;
          if (this.progress.totalBumperHits >= 15) {
            this.unlockBadge('bumper_party');
          }
          break;
        }
        case 'rubber_post':
          this.audio.play('slingshot', { pan, gain: 0.48, rate: 1.25 });
          this.scene3d.spawnBurst(ev.x, ev.z, 0xfef08a, 5, 1.0);
          this.addScore(45);
          this.addPowerCharge(2);
          break;
        case 'whirlpool_boost':
          this.audio.play('spinner-tick', { pan: 0, gain: 0.6, rate: 0.85 });
          this.scene3d.spawnBurst(ev.x, ev.z, 0x38bdf8, 8, 0.5);
          this.addScore(activePup === 'zuma' ? 160 : 90);
          this.addPowerCharge(5);
          break;
        case 'scoop_capture':
          this.audio.play('pup-bark', { pan, gain: 0.9, rate: 1.08 });
          this.scene3d.spawnBurst(SCOOP_POS.x, SCOOP_POS.z, 0xfacc15, 18, 1.0);
          this.scene3d.spawnShockwave(SCOOP_POS.x, SCOOP_POS.z, 0xfacc15, 3.8);
          this.awardScoopMystery();
          break;
        case 'scoop_eject':
          this.audio.play('plunger-launch', { pan, gain: 0.82, rate: 1.15 });
          this.scene3d.spawnBurst(SCOOP_POS.x, SCOOP_POS.z, 0x38bdf8, 14, 1.2);
          break;
        case 'slingshot':
          this.audio.play('slingshot', { pan, gain: 0.82 });
          this.scene3d.spawnBurst(ev.x, ev.z, 0xfacc15, 8, 1.0);
          this.addScore(80);
          this.addPowerCharge(5);
          break;
        case 'drop_target':
          this.audio.play('drop-target', { pan, gain: 0.9 });
          this.scene3d.spawnBurst(ev.x, ev.z, 0xc084fc, 12, 1.1);
          this.addScore(activePup === 'rubble' ? 375 : 250);
          this.addPowerCharge(activePup === 'rubble' ? 14 : 10);
          this.advanceMission('targets', 1);
          break;
        case 'drop_bank_clear':
          this.audio.play('pup-bark', { pan: -0.4, gain: 0.8 });
          this.scene3d.spawnBurst(ev.x, ev.z, 0xfacc15, 22, 1.4);
          this.addScore(650);
          this.unlockBadge('kitty_catcher');
          break;
        case 'standup_target':
          this.audio.play('drop-target', { pan, gain: 0.85, rate: 1.14 });
          this.scene3d.spawnBurst(ev.x, ev.z, 0x38bdf8, 10, 1.1);
          this.addScore(activePup === 'rubble' ? 320 : 200);
          this.addPowerCharge(activePup === 'rubble' ? 12 : 8);
          break;
        case 'standup_bank_clear':
          this.audio.play('power-activate', { pan: 0.4, gain: 0.78 });
          this.scene3d.spawnBurst(ev.x, ev.z, 0xfacc15, 24, 1.4);
          this.addScore(750);
          this.addPowerCharge(25);
          break;
        case 'ramp_enter':
          this.audio.play('ramp-whoosh', { pan: -0.35, gain: 0.95 });
          this.scene3d.spawnBurst(ev.x, ev.z, 0x38bdf8, 16, 1.4);
          this.scene3d.triggerAllPupsCheer();
          this.addScore(activePup === 'chase' ? 750 : 500);
          this.addPowerCharge(24);
          this.advanceMission('ramp', 1);
          this.unlockBadge('lookout_slide');
          break;
        case 'ramp_complete':
          this.scene3d.spawnBurst(ev.x, ev.z, 0xfacc15, 14, 1.2);
          this.addScore(350);
          break;
        case 'spinner':
          this.audio.playSpinnerTick(pan, ev.intensity ?? 10);
          this.scene3d.spawnBurst(ev.x, ev.z, 0xff5eb8, 4, 2.0);
          this.addScore(activePup === 'skye' ? 100 : 60);
          this.addPowerCharge(4);
          this.advanceMission('spinner', 1);
          if ((ev.intensity ?? 0) > 18) this.unlockBadge('sky_spinner');
          break;
        case 'skill_shot':
          this.audio.play('rescue-fanfare', { pan, gain: 0.85, rate: 1.12 });
          this.scene3d.spawnBurst(ev.x, ev.z, 0xfef08a, 24, 1.4);
          this.scene3d.spawnShockwave(ev.x, ev.z, 0xfacc15, 4.5);
          this.addScore(1000);
          this.addPowerCharge(35);
          this.showCelebration({ kind: 'skill', color: '#f59e0b', emoji: '🎯⭐✨' });
          break;
        case 'rollover':
          this.audio.play('bumper-4', { pan, gain: 0.55 });
          this.scene3d.spawnBurst(ev.x, ev.z, activePup === 'chase' ? 0x3b82f6 : 0xfacc15, 8, 0.8);
          this.addScore(activePup === 'chase' ? 220 : 120);
          this.addPowerCharge(5);
          break;
        case 'rollover_complete':
          this.hud.multiplier = Math.min(6, this.hud.multiplier + 1);
          this.audio.play('power-activate', { pan: 0, gain: 0.8 });
          this.scene3d.spawnBurst(ev.x, ev.z, 0x22c55e, 24, 1.5);
          this.addScore(800);
          this.unlockBadge('paw_lanes');
          break;
        case 'center_save':
          this.audio.play('slingshot', { pan: 0, gain: 0.85, rate: 1.15 });
          this.scene3d.spawnBurst(ev.x, ev.z, 0xfacc15, 12, 1.0);
          this.scene3d.triggerPupCheer('rubble');
          this.addScore(100);
          break;
        case 'kickback':
          this.audio.play('slingshot', { pan, gain: 0.88, rate: 1.2 });
          this.scene3d.spawnBurst(ev.x, ev.z, 0x22c55e, 16, 1.0);
          this.scene3d.triggerPupCheer('rocky');
          this.addScore(activePup === 'rocky' ? 250 : 100);
          if (activePup === 'rocky') this.addPowerCharge(22);
          break;
        case 'wall_hit':
          this.audio.playWallTap(pan, ev.intensity ?? 8);
          break;
        case 'ball_drain':
          this.handleBallDrain();
          break;
      }
    }
  }

  private handleBallDrain(): void {
    if (this.physics.balls.length > 0) {
      if (this.physics.balls.length === 1) {
        this.hud.multiballActive = false;
        this.audio.setHeroIntensity(this.hud.powerActiveTimer > 0 ? 0.8 : 0.25);
      }
      this.emitHud();
      return;
    }

    if (this.hud.ballSaveTimer > 0) {
      this.audio.play('ball-save', { gain: 0.95 });
      this.scene3d.triggerSkyeHelicopter();
      this.physics.spawnExtraBall(PLAYFIELD_CX, -11.5, (Math.random() - 0.5) * 6, 4);
      this.scene3d.spawnBurst(PLAYFIELD_CX, -11.5, 0xff5eb8, 22, 3.0);
      this.showCelebration({ kind: 'save', color: '#ff5eb8', pupId: 'skye' });
      this.emitHud();
      return;
    }

    this.audio.play('drain-gentle', { gain: 0.82 });
    this.hud.ballsLeft -= 1;
    this.hud.multiballActive = false;
    this.hud.multiplier = 1;
    this.audio.setHeroIntensity(0.2);

    if (this.hud.ballsLeft <= 0) {
      this.hud.phase = 'gameover';
      this.scene3d.setPowerActiveVisual(false);
      this.audio.setHeroIntensity(0);
      this.audio.play('rescue-fanfare', { gain: 0.9 });
      this.scene3d.spawnFireworks();
      this.scene3d.triggerAllPupsCheer();
      saveProgress(this.progress);
      this.onProgressChange({ ...this.progress });
      this.emitHud();
      return;
    }

    if (this.hud.mode === 'versus') {
      this.hud.activePlayer = this.hud.activePlayer === 0 ? 1 : 0;
      const nextPup = this.hud.playerPups[this.hud.activePlayer];
      this.recordPupPlayed(nextPup);
      this.applyActivePupTheme(nextPup);
      this.audio.play('pup-bark', { gain: 0.75 });
    }

    this.spawnNextBall(false);
    this.emitHud();
  }

  private pollGamepad(): void {
    if (this.hud.phase !== 'playing' || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    const pad = pads.find((p) => p && p.connected);
    if (!pad) return;

    const left = !!(pad.buttons[4]?.pressed || pad.buttons[6]?.pressed || pad.axes[0] < -0.5);
    const right = !!(pad.buttons[5]?.pressed || pad.buttons[7]?.pressed || pad.axes[0] > 0.5);
    const launch = !!(pad.buttons[0]?.pressed || pad.buttons[2]?.pressed);
    const power = !!(pad.buttons[1]?.pressed || pad.buttons[3]?.pressed);

    if (left !== this.gamepadPrev.left) {
      this.setLeftFlipper(left);
      this.gamepadPrev.left = left;
    }
    if (right !== this.gamepadPrev.right) {
      this.setRightFlipper(right);
      this.gamepadPrev.right = right;
    }
    if (launch !== this.gamepadPrev.launch) {
      if (launch) this.beginPlungerCharge();
      else this.releasePlunger(false);
      this.gamepadPrev.launch = launch;
    }
    if (power && !this.gamepadPrev.power) {
      this.activatePupPower();
    }
    this.gamepadPrev.power = power;
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.pollGamepad();

    if (this.hud.phase === 'playing') {
      const events = this.physics.step(dt);
      if (events.length > 0) this.handleEvents(events);

      if (this.hud.ballSaveTimer > 0) {
        this.hud.ballSaveTimer = Math.max(0, this.hud.ballSaveTimer - dt);
      }
      if (this.hud.powerActiveTimer > 0) {
        this.hud.powerActiveTimer = Math.max(0, this.hud.powerActiveTimer - dt);
        if (this.hud.powerActiveTimer <= 0) {
          this.scene3d.setPowerActiveVisual(false);
          this.syncDifficultyAssists();
          if (!this.hud.multiballActive) this.audio.setHeroIntensity(0.25);
        }
      }
      if (this.celebrationTimer > 0) {
        this.celebrationTimer -= dt;
        if (this.celebrationTimer <= 0) {
          this.hud.celebration = null;
          this.emitHud();
        }
      }

      const waiting = this.physics.balls.some((b) => b.inShooterLane && b.z > 13.5);
      this.hud.ballWaitingInPlunger = waiting;
      this.hud.plungerPull = this.physics.plungerPull;
      this.hud.ballCount = this.physics.balls.length;

      // In PUP/CO-OP mode, auto-unleash Pup Power after 3.5s at 100% so a 4yo never misses it!
      if (
        this.hud.powerCharge >= 100 &&
        !waiting &&
        (this.hud.mode === 'pup' || this.hud.mode === 'coop')
      ) {
        this.powerAutoFireTimer += dt;
        if (this.powerAutoFireTimer > 3.5) {
          this.activatePupPower();
        }
      } else {
        this.powerAutoFireTimer = 0;
      }

      // Gentle auto-launch helper after 8s in Pup Mode if a 4-year-old forgets to tap launch
      if (waiting && (this.hud.mode === 'pup' || this.hud.mode === 'coop') && !this.physics.plungerCharging) {
        this.plungerAutoTimer += dt;
        if (this.plungerAutoTimer > 8.5) {
          this.releasePlunger(true);
        }
      } else {
        this.plungerAutoTimer = 0;
      }

      this.audio.setRollSpeed(this.physics.getMaxBallSpeed());

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.05) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
    } else {
      this.audio.setRollSpeed(0);
    }

    this.scene3d.syncAndRender(this.physics, this.hud.mission, dt);
  };

  private emitHud(): void {
    this.onHudChange({
      ...this.hud,
      playerPups: [...this.hud.playerPups] as [PupId, PupId],
      scores: [...this.hud.scores] as [number, number],
      mission: { ...this.hud.mission },
      newlyUnlockedBadges: [...this.hud.newlyUnlockedBadges],
    });
  }

  public resize(): void {
    this.scene3d.resize();
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.scene3d.dispose();
    this.audio.dispose();
  }
}
