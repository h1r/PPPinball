import type {
  BallEntity,
  BumperState,
  DropTargetState,
  GameMode,
  PhysicsEvent,
  PupId,
  RolloverState,
  RubberPostState,
  StandupTargetState,
} from './types';

interface Segment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  restitution: number;
  friction: number;
  isSlingshot?: boolean;
  isOneWayTop?: boolean;
}

export interface FlipperState {
  side: 'left' | 'right';
  pivotX: number;
  pivotZ: number;
  length: number;
  baseRadius: number;
  tipRadius: number;
  restAngle: number;
  activeAngle: number;
  angle: number;
  angularVelocity: number;
  pressed: boolean;
}

export const PLAYFIELD_CX = -1.05;
export const BALL_RADIUS = 0.62;
export const SHOOTER_X = 10.45;
export const SHOOTER_REST_Z = 18.4;

// Chaos furniture coordinates (shared with Scene3D!)
export const WHIRLPOOL_POS = { x: PLAYFIELD_CX, z: 4.1, radius: 2.35 };
export const SCOOP_POS = { x: 3.1, z: -11.3, radius: 0.92 };

export class PinballPhysics {
  public balls: BallEntity[] = [];
  public bumpers: BumperState[] = [];
  public rubberPosts: RubberPostState[] = [];
  public dropTargets: DropTargetState[] = [];
  public standupTargets: StandupTargetState[] = [];
  public rollovers: RolloverState[] = [];
  public leftFlipper: FlipperState;
  public rightFlipper: FlipperState;

  public plungerPull = 0; // 0..1
  public plungerCharging = false;
  public spinnerAngle = 0;
  public spinnerVel = 0;
  private spinnerAccum = 0;

  // Adventure Bay Whirlpool spinning turntable & Ryder's Rescue Scoop
  public whirlpoolAngle = 0;
  public whirlpoolSpeed = 4.4; // rad/s (2x when Zuma active!)
  public whirlpoolFlash = 0;
  public scoopFlash = 0;
  public scoopOccupied = false;
  private scoopCooldown = 0;

  public centerSaverActive = true;
  public centerSaverRadius = 0.82;
  public centerSaverFlash = 0;
  public outlaneKickbackActive = true;
  public leftKickbackFlash = 0;
  public rightKickbackFlash = 0;
  public slingshotFlashL = 0;
  public slingshotFlashR = 0;

  // Active Pup & Pup Power flags
  public activePup: PupId = 'chase';
  public waveBoostActive = false; // Zuma power
  public sirenMagnetActive = false; // Chase power
  public superRecycleActive = false; // Rocky power

  public mode: GameMode = 'pup';
  private segments: Segment[] = [];
  private nextBallId = 1;
  private dropBankResetTimer = 0;
  private standupResetTimer = 0;
  private nudgeCooldown = 0;
  private whirlpoolSoundTimer = 0;
  private ballAnchors = new Map<number, { x: number; z: number }>();

  constructor() {
    this.leftFlipper = {
      side: 'left',
      pivotX: PLAYFIELD_CX - 4.4,
      pivotZ: 16.2,
      length: 3.6,
      baseRadius: 0.52,
      tipRadius: 0.36,
      restAngle: 0.46, // +26.4 deg
      activeAngle: -0.56, // -32 deg
      angle: 0.46,
      angularVelocity: 0,
      pressed: false,
    };

    this.rightFlipper = {
      side: 'right',
      pivotX: PLAYFIELD_CX + 4.4,
      pivotZ: 16.2,
      length: 3.6,
      baseRadius: 0.52,
      tipRadius: 0.36,
      restAngle: Math.PI - 0.46,
      activeAngle: Math.PI + 0.56,
      angle: Math.PI - 0.46,
      angularVelocity: 0,
      pressed: false,
    };

    this.buildTableGeometry();
    this.resetTableElements();
  }

  private buildTableGeometry(): void {
    const segs: Segment[] = [];
    const addSeg = (
      x1: number,
      z1: number,
      x2: number,
      z2: number,
      restitution = 0.62,
      friction = 0.22,
      extra?: Partial<Segment>
    ) => {
      segs.push({ x1, z1, x2, z2, restitution, friction, ...extra });
    };

    // 1. Outer Left & Right Cabinet Walls (meet the analytical top arch seamlessly at z = -12.0!)
    addSeg(-11.5, -12.0, -11.5, 16.5, 0.62, 0.18);
    addSeg(11.5, -12.0, 11.5, 20.2, 0.56, 0.14);

    // 2. Plunger Lane Divider Wall & Bottom Floor
    addSeg(9.4, -10.4, 9.4, 20.2, 0.56, 0.14);
    addSeg(9.4, 20.2, 11.5, 20.2, 0.3, 0.2);

    // 3. One-Way Gate at top of shooter lane (blocks playfield re-entry; lets shooter launches glide through!)
    addSeg(9.4, -10.4, 10.95, -14.2, 0.5, 0.12, { isOneWayTop: true });

    // 4. Upper-Left Ramp Divider & P-A-W Rollover Lane Dividers (all capped with rounded rubber posts!)
    addSeg(-5.7, -15.4, -5.7, -11.8, 0.6, 0.22);
    addSeg(-2.6, -16.6, -2.6, -13.6, 0.6, 0.22);
    addSeg(0.5, -16.6, 0.5, -13.6, 0.6, 0.22);
    addSeg(3.6, -16.6, 3.6, -13.6, 0.6, 0.22);

    // 5. Right Orbit Inner Guide (separates main playfield from Skye's Helicopter Spinner lane)
    addSeg(5.0, -9.2, 5.2, -3.5, 0.6, 0.22);
    addSeg(5.2, -3.5, 5.0, 4.4, 0.6, 0.22);

    // 6. Left & Right Slingshots (symmetrical around PLAYFIELD_CX = -1.05, >=1.80 inlane clearance!)
    addSeg(-7.85, 9.6, -5.85, 13.7, 1.32, 0.32, { isSlingshot: true });
    addSeg(-7.85, 9.6, -7.85, 12.8, 0.62, 0.24);
    addSeg(-7.85, 12.8, -5.85, 13.7, 0.62, 0.24);

    addSeg(5.75, 9.6, 3.75, 13.7, 1.32, 0.32, { isSlingshot: true });
    addSeg(5.75, 9.6, 5.75, 12.8, 0.62, 0.24);
    addSeg(5.75, 12.8, 3.75, 13.7, 0.62, 0.24);

    // 7. Inlane Guides leading cleanly onto Flipper Pivots
    addSeg(-9.65, 9.2, -9.65, 13.9, 0.5, 0.18);
    addSeg(-9.65, 13.9, this.leftFlipper.pivotX, this.leftFlipper.pivotZ, 0.42, 0.2);

    addSeg(7.55, 9.2, 7.55, 13.9, 0.5, 0.18);
    addSeg(7.55, 13.9, this.rightFlipper.pivotX, this.rightFlipper.pivotZ, 0.42, 0.2);

    // 8. Lower Drain Apron
    addSeg(-11.5, 16.5, PLAYFIELD_CX - 3.6, 20.6, 0.45, 0.16);
    addSeg(9.4, 16.5, PLAYFIELD_CX + 3.6, 20.6, 0.45, 0.16);

    this.segments = segs;
  }

  public resetTableElements(): void {
    this.bumpers = [
      { id: 0, x: PLAYFIELD_CX - 3.3, z: -7.1, radius: 1.5, colorHex: 0x1d6bff, pupId: 'chase', hitFlash: 0 },
      { id: 1, x: PLAYFIELD_CX + 3.2, z: -7.1, radius: 1.5, colorHex: 0xff384c, pupId: 'marshall', hitFlash: 0 },
      { id: 2, x: PLAYFIELD_CX, z: -2.4, radius: 1.6, colorHex: 0xff5eb8, pupId: 'skye', hitFlash: 0 },
    ];

    // 12 Bouncy Round Rubber-Ringed Posts for authentic pinball chaos & ZERO tip-balancing!
    this.rubberPosts = [
      // Upper-left active curve kicker — permanently prevents top-left stalling!
      { id: 0, x: -9.85, z: -13.9, radius: 0.62, restitution: 1.38, colorHex: 0xfacc15, isKicker: true, hitFlash: 0 },
      // Rounded rubber caps on all 4 upper lane divider tops (impossible to balance on!)
      { id: 1, x: -5.7, z: -15.5, radius: 0.46, restitution: 0.92, colorHex: 0x38bdf8, hitFlash: 0 },
      { id: 2, x: -2.6, z: -16.7, radius: 0.46, restitution: 0.92, colorHex: 0x38bdf8, hitFlash: 0 },
      { id: 3, x: 0.5, z: -16.7, radius: 0.46, restitution: 0.92, colorHex: 0x38bdf8, hitFlash: 0 },
      { id: 4, x: 3.6, z: -16.7, radius: 0.46, restitution: 0.92, colorHex: 0x38bdf8, hitFlash: 0 },
      // Ramp entrance & right-orbit shoulder posts (hitting 2mm left vs right changes everything!)
      { id: 5, x: -5.7, z: -11.7, radius: 0.48, restitution: 0.95, colorHex: 0xfacc15, hitFlash: 0 },
      { id: 6, x: 5.0, z: -9.3, radius: 0.48, restitution: 0.95, colorHex: 0xff5eb8, hitFlash: 0 },
      // Mid-field chaos deflector posts flanking the Whirlpool Disc!
      { id: 7, x: -5.85, z: 3.6, radius: 0.54, restitution: 1.12, colorHex: 0x22c55e, hitFlash: 0 },
      { id: 8, x: 3.1, z: 6.2, radius: 0.54, restitution: 1.12, colorHex: 0xff7a18, hitFlash: 0 },
      // Slingshot upper guard posts & inlane entrance pegs
      { id: 9, x: -7.85, z: 9.5, radius: 0.46, restitution: 0.95, colorHex: 0xffb800, hitFlash: 0 },
      { id: 10, x: 5.75, z: 9.5, radius: 0.46, restitution: 0.95, colorHex: 0x22c55e, hitFlash: 0 },
      { id: 11, x: -9.65, z: 9.1, radius: 0.26, restitution: 0.85, colorHex: 0xffffff, hitFlash: 0 },
      { id: 12, x: 7.55, z: 9.1, radius: 0.26, restitution: 0.85, colorHex: 0xffffff, hitFlash: 0 },
    ];

    this.dropTargets = [
      { id: 0, x: -9.85, z: -0.2, nx: 0.96, nz: 0.28, down: false, hitFlash: 0 },
      { id: 1, x: -9.55, z: 2.2, nx: 0.96, nz: 0.28, down: false, hitFlash: 0 },
      { id: 2, x: -9.25, z: 4.6, nx: 0.96, nz: 0.28, down: false, hitFlash: 0 },
    ];

    // 3 Bouncy Standup Paw Targets on the right inner wall (great for late-tip cross-shots!)
    this.standupTargets = [
      { id: 0, x: 4.55, z: -1.4, lit: false, hitFlash: 0 },
      { id: 1, x: 4.65, z: 0.9, lit: false, hitFlash: 0 },
      { id: 2, x: 4.55, z: 3.2, lit: false, hitFlash: 0 },
    ];

    const skillIdx = Math.floor(Math.random() * 3);
    this.rollovers = [
      { id: 0, x: -4.15, z: -15.2, lit: false, skillShot: skillIdx === 0, cooldown: 0 },
      { id: 1, x: -1.05, z: -15.2, lit: false, skillShot: skillIdx === 1, cooldown: 0 },
      { id: 2, x: 2.05, z: -15.2, lit: false, skillShot: skillIdx === 2, cooldown: 0 },
    ];
  }

  public pickNewSkillShot(): void {
    const idx = Math.floor(Math.random() * this.rollovers.length);
    this.rollovers.forEach((r, i) => {
      r.skillShot = i === idx;
    });
  }

  public spawnBallInPlunger(): BallEntity {
    this.pickNewSkillShot();
    const ball: BallEntity = {
      id: this.nextBallId++,
      x: SHOOTER_X,
      y: BALL_RADIUS,
      z: SHOOTER_REST_Z - 1.1,
      vx: 0,
      vz: 0,
      spin: 0,
      radius: BALL_RADIUS,
      inShooterLane: true,
      onRamp: false,
      rampT: 0,
      inScoopTimer: 0,
      stuckTimer: 0,
      trail: [],
    };
    this.balls.push(ball);
    return ball;
  }

  public spawnExtraBall(x = PLAYFIELD_CX, z = -11.8, vx?: number, vz?: number): BallEntity {
    const ball: BallEntity = {
      id: this.nextBallId++,
      x: x + (Math.random() - 0.5) * 1.8,
      y: BALL_RADIUS + 2.5,
      z,
      vx: vx ?? (Math.random() - 0.5) * 16,
      vz: vz ?? 5 + Math.random() * 6,
      spin: (Math.random() - 0.5) * 10,
      radius: BALL_RADIUS,
      inShooterLane: false,
      onRamp: false,
      rampT: 0,
      inScoopTimer: 0,
      stuckTimer: 0,
      trail: [],
    };
    this.balls.push(ball);
    return ball;
  }

  public launchPlunger(power = 0.85, events?: PhysicsEvent[]): boolean {
    const clamped = Math.max(0.55, Math.min(1.0, power));
    let launched = false;
    for (const ball of this.balls) {
      if (ball.inShooterLane && ball.z > 12.0) {
        // Real spring coil micro-variance so every launch explores different top-arch drop points!
        const jitter = (Math.random() - 0.5) * 5.2;
        ball.vz = -(44 + clamped * 17 + jitter);
        ball.vx = (Math.random() - 0.5) * 0.9;
        ball.spin = (Math.random() - 0.5) * 8;
        launched = true;
      }
    }
    this.plungerPull = 0;
    this.plungerCharging = false;
    if (launched && events) {
      events.push({ type: 'plunger_launch', x: SHOOTER_X, z: SHOOTER_REST_Z, intensity: clamped });
    }
    return launched;
  }

  public nudgeTable(dirX = 0, events?: PhysicsEvent[]): boolean {
    if (this.nudgeCooldown > 0) return false;
    this.nudgeCooldown = 0.45;
    let nudged = false;
    for (const b of this.balls) {
      if (b.inShooterLane || b.onRamp || b.inScoopTimer > 0) continue;
      const dx = dirX !== 0 ? dirX : (Math.random() - 0.5) * 2;
      b.vx += dx * 6.5;
      b.vz -= 4.2;
      b.spin += dx * 5.0;
      nudged = true;
    }
    if (nudged && events) {
      events.push({ type: 'nudge', x: PLAYFIELD_CX, z: 5, intensity: 1 });
    }
    return nudged;
  }

  public smashAllTargets(events: PhysicsEvent[]): void {
    for (const d of this.dropTargets) {
      if (!d.down) {
        d.down = true;
        d.hitFlash = 1.0;
        events.push({ type: 'drop_target', x: d.x, z: d.z, index: d.id });
      }
    }
    this.dropBankResetTimer = 2.0;
    events.push({ type: 'drop_bank_clear', x: -9.5, z: 2.2 });

    for (const st of this.standupTargets) {
      st.lit = true;
      st.hitFlash = 1.0;
    }
    this.standupResetTimer = 2.0;
    events.push({ type: 'standup_bank_clear', x: 4.6, z: 0.9 });
  }

  public setLeftFlipper(pressed: boolean, events?: PhysicsEvent[]): void {
    if (this.leftFlipper.pressed !== pressed) {
      this.leftFlipper.pressed = pressed;
      events?.push({
        type: pressed ? 'flipper_up' : 'flipper_down',
        x: this.leftFlipper.pivotX,
        z: this.leftFlipper.pivotZ,
      });
    }
  }

  public setRightFlipper(pressed: boolean, events?: PhysicsEvent[]): void {
    if (this.rightFlipper.pressed !== pressed) {
      this.rightFlipper.pressed = pressed;
      events?.push({
        type: pressed ? 'flipper_up' : 'flipper_down',
        x: this.rightFlipper.pivotX,
        z: this.rightFlipper.pivotZ,
      });
    }
  }

  public getRampPosition(t: number): { x: number; y: number; z: number } {
    if (t < 0.25) {
      const u = t / 0.25;
      return {
        x: -7.8 + (-1.05 - 3.0 + 7.8) * u,
        y: BALL_RADIUS + u * 4.4,
        z: -9.6 + (-15.5 + 9.6) * u,
      };
    } else if (t < 0.72) {
      const u = (t - 0.25) / 0.47;
      const angle = Math.PI + u * Math.PI * 2.15;
      const radius = 3.1 - u * 0.35;
      return {
        x: PLAYFIELD_CX + Math.cos(angle) * radius,
        y: 5.05 - u * 1.4,
        z: -16.2 + Math.sin(angle) * radius,
      };
    } else {
      const u = (t - 0.72) / 0.28;
      const sx = PLAYFIELD_CX - 2.6;
      const sz = -15.5;
      const ex = -8.75;
      const ez = 10.6;
      const cx = -10.4;
      const cz = -2.0;
      const inv = 1 - u;
      return {
        x: inv * inv * sx + 2 * inv * u * cx + u * u * ex,
        y: 3.65 * (1 - u) + BALL_RADIUS * u,
        z: inv * inv * sz + 2 * inv * u * cz + u * u * ez,
      };
    }
  }

  public step(dtRaw: number): PhysicsEvent[] {
    const dt = Math.min(dtRaw, 0.033);
    const events: PhysicsEvent[] = [];

    // Animate visual timers
    for (const b of this.bumpers) b.hitFlash = Math.max(0, b.hitFlash - dt * 3.8);
    for (const p of this.rubberPosts) p.hitFlash = Math.max(0, p.hitFlash - dt * 4.5);
    for (const d of this.dropTargets) d.hitFlash = Math.max(0, d.hitFlash - dt * 4.0);
    for (const st of this.standupTargets) st.hitFlash = Math.max(0, st.hitFlash - dt * 4.0);
    for (const r of this.rollovers) r.cooldown = Math.max(0, r.cooldown - dt);

    this.centerSaverFlash = Math.max(0, this.centerSaverFlash - dt * 3.5);
    this.leftKickbackFlash = Math.max(0, this.leftKickbackFlash - dt * 3.5);
    this.rightKickbackFlash = Math.max(0, this.rightKickbackFlash - dt * 3.5);
    this.slingshotFlashL = Math.max(0, this.slingshotFlashL - dt * 5.0);
    this.slingshotFlashR = Math.max(0, this.slingshotFlashR - dt * 5.0);
    this.whirlpoolFlash = Math.max(0, this.whirlpoolFlash - dt * 3.0);
    this.scoopFlash = Math.max(0, this.scoopFlash - dt * 2.5);
    this.scoopCooldown = Math.max(0, this.scoopCooldown - dt);
    this.nudgeCooldown = Math.max(0, this.nudgeCooldown - dt);
    this.whirlpoolSoundTimer = Math.max(0, this.whirlpoolSoundTimer - dt);

    // Whirlpool Turntable rotation (Zuma spins it 2x faster!)
    const targetWhirlSpeed =
      this.waveBoostActive ? 10.5 : this.activePup === 'zuma' ? 7.8 : 4.2;
    this.whirlpoolSpeed += (targetWhirlSpeed - this.whirlpoolSpeed) * Math.min(1, dt * 5);
    this.whirlpoolAngle += this.whirlpoolSpeed * dt;

    if (this.dropBankResetTimer > 0) {
      this.dropBankResetTimer -= dt;
      if (this.dropBankResetTimer <= 0) {
        for (const d of this.dropTargets) d.down = false;
      }
    }
    if (this.standupResetTimer > 0) {
      this.standupResetTimer -= dt;
      if (this.standupResetTimer <= 0) {
        for (const st of this.standupTargets) st.lit = false;
      }
    }

    if (this.plungerCharging) {
      this.plungerPull = Math.min(1, this.plungerPull + dt * 1.25);
    }

    // Spinner rotation physics (Skye spins 1.8x faster!)
    if (Math.abs(this.spinnerVel) > 0.1) {
      const prevAngle = this.spinnerAngle;
      this.spinnerAngle += this.spinnerVel * dt;
      this.spinnerVel *= Math.pow(this.activePup === 'skye' ? 0.42 : 0.28, dt);
      this.spinnerAccum += Math.abs(this.spinnerAngle - prevAngle);
      if (this.spinnerAccum >= Math.PI) {
        this.spinnerAccum -= Math.PI;
        events.push({ type: 'spinner', x: 7.2, z: -2.0, intensity: Math.abs(this.spinnerVel) });
      }
    } else {
      this.spinnerVel = 0;
    }

    this.scoopOccupied = false;

    const SUBSTEPS = 6;
    const subDt = dt / SUBSTEPS;
    const gravity = this.mode === 'arcade' ? 24.5 : 20.2;

    for (let s = 0; s < SUBSTEPS; s++) {
      this.stepFlipper(this.leftFlipper, subDt);
      this.stepFlipper(this.rightFlipper, subDt);

      for (const ball of this.balls) {
        // 1. Ryder's Rescue Scoop Hold & Eject!
        if (ball.inScoopTimer > 0) {
          this.scoopOccupied = true;
          ball.inScoopTimer -= subDt;
          ball.x = SCOOP_POS.x;
          ball.z = SCOOP_POS.z;
          ball.y = BALL_RADIUS * 0.55;
          if (ball.inScoopTimer <= 0) {
            ball.inScoopTimer = 0;
            ball.y = BALL_RADIUS;
            // Kick out at an exciting varied diagonal into the mid-field / bumpers!
            const ejectAngle = Math.PI * 0.58 + (Math.random() - 0.5) * 0.9;
            const ejectSpeed = 23 + Math.random() * 8;
            ball.vx = Math.cos(ejectAngle) * ejectSpeed;
            ball.vz = Math.sin(ejectAngle) * ejectSpeed;
            ball.spin = (Math.random() - 0.5) * 16;
            this.scoopCooldown = 1.4;
            this.scoopFlash = 1.0;
            events.push({ type: 'scoop_eject', x: SCOOP_POS.x, z: SCOOP_POS.z });
          }
          continue;
        }

        // 2. Lookout Tower 3D Spiral Ramp Riding
        if (ball.onRamp) {
          ball.rampT += subDt * 0.64;
          if (ball.rampT >= 1.0) {
            ball.onRamp = false;
            ball.rampT = 0;
            const endPos = this.getRampPosition(1.0);
            ball.x = endPos.x;
            ball.y = BALL_RADIUS;
            ball.z = endPos.z;
            ball.vx = 0.8 + (Math.random() - 0.5) * 1.6;
            ball.vz = 10.0;
            ball.spin = (Math.random() - 0.5) * 6;
            events.push({ type: 'ramp_complete', x: ball.x, z: ball.z });
          } else {
            const p = this.getRampPosition(ball.rampT);
            ball.x = p.x;
            ball.y = p.y;
            ball.z = p.z;
          }
          continue;
        }

        if (ball.y > BALL_RADIUS) {
          ball.y = Math.max(BALL_RADIUS, ball.y - subDt * 9.5);
        }

        // Gravity, subtle rolling drag, and 2D Spin (English / Magnus curve!)
        ball.vz += gravity * subDt;
        if (!ball.inShooterLane) {
          // Subtle curved Magnus pull from ball spin
          const magnus = 0.014;
          ball.vx += -ball.vz * ball.spin * magnus * subDt;
          ball.vz += ball.vx * ball.spin * magnus * subDt;
          ball.spin *= Math.pow(0.94, subDt * 60);
        }

        const drag = Math.pow(0.994, subDt * 60);
        ball.vx *= drag;
        ball.vz *= drag;

        // Adventure Bay Whirlpool Spinning Disc Force!
        if (!ball.inShooterLane) {
          const wdx = ball.x - WHIRLPOOL_POS.x;
          const wdz = ball.z - WHIRLPOOL_POS.z;
          const wDist = Math.hypot(wdx, wdz);
          if (wDist < WHIRLPOOL_POS.radius) {
            // Surface velocity of rotating disc at ball contact point
            const surfVx = -this.whirlpoolSpeed * wdz * 1.45;
            const surfVz = this.whirlpoolSpeed * wdx * 1.45;
            const grip = this.waveBoostActive ? 8.5 : this.activePup === 'zuma' ? 7.2 : 5.2;
            ball.vx += (surfVx - ball.vx) * grip * subDt;
            ball.vz += (surfVz - ball.vz) * grip * subDt;
            // Slight outward centrifugal fling so ball never traps at the exact center!
            if (wDist > 0.08) {
              ball.vx += (wdx / wDist) * 14 * subDt;
              ball.vz += (wdz / wDist) * 14 * subDt;
            } else {
              const ang = Math.random() * Math.PI * 2;
              ball.vx += Math.cos(ang) * 12;
              ball.vz += Math.sin(ang) * 12;
            }
            ball.spin += this.whirlpoolSpeed * 2.5 * subDt;
            this.whirlpoolFlash = Math.min(1, this.whirlpoolFlash + subDt * 6);
            if (this.whirlpoolSoundTimer <= 0) {
              this.whirlpoolSoundTimer = 0.45;
              events.push({ type: 'whirlpool_boost', x: WHIRLPOOL_POS.x, z: WHIRLPOOL_POS.z });
            }
          }
        }

        // Chase's Siren Magnet gently bends upward shots toward Lookout Ramp!
        if (this.sirenMagnetActive && !ball.inShooterLane && ball.vz < -5 && ball.z > -10 && ball.z < 5) {
          const dx = -7.8 - ball.x;
          const dz = -9.6 - ball.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 10.5 && dist > 0.5) {
            ball.vx += (dx / dist) * 16 * subDt;
            ball.vz += (dz / dist) * 7 * subDt;
          }
        }

        // Speed cap
        const maxSpeed = 66;
        const speed = Math.hypot(ball.vx, ball.vz);
        if (speed > maxSpeed) {
          const sc = maxSpeed / speed;
          ball.vx *= sc;
          ball.vz *= sc;
        }
        ball.spin = Math.max(-35, Math.min(35, ball.spin));

        ball.x += ball.vx * subDt;
        ball.z += ball.vz * subDt;

        if (ball.inShooterLane && ball.x < 8.6) {
          ball.inShooterLane = false;
        }

        // Shooter plunger rest floor
        if (ball.inShooterLane) {
          const plungerZ = SHOOTER_REST_Z - 1.1 + this.plungerPull * 1.4;
          if (ball.z > plungerZ) {
            ball.z = plungerZ;
            if (ball.vz > 0) ball.vz *= -0.15;
            ball.vx *= 0.6;
          }
        }

        // 3. EXACT ANALYTICAL SMOOTH ELLIPTICAL TOP ARCH (z < -12.0) — Zero polygon corners, zero hangs!
        if (ball.z < -12.0) {
          this.resolveAnalyticalTopArch(ball, events);
        }

        // 4. Segment collisions (walls, slingshots, inlanes, one-way gate)
        for (const seg of this.segments) {
          if (seg.isOneWayTop && ball.inShooterLane) continue;
          this.resolveBallSegment(ball, seg, events);
        }

        // 5. Flipper collisions (true ~110° continuous aiming + spin transfer!)
        this.resolveBallFlipper(ball, this.leftFlipper);
        this.resolveBallFlipper(ball, this.rightFlipper);

        // 6. Round Rubber-Ringed Posts (pinball chaos furniture + upper-left anti-hang kicker!)
        for (const post of this.rubberPosts) {
          const dx = ball.x - post.x;
          const dz = ball.z - post.z;
          const dist = Math.hypot(dx, dz);
          const minDist = ball.radius + post.radius;
          if (dist < minDist && dist > 1e-5) {
            let nx = dx / dist;
            let nz = dz / dist;
            // Prevent dead-center vertical balancing on top of ANY post!
            if (Math.abs(nx) < 0.12 && nz < -0.85) {
              nx = (ball.vx >= 0 ? 1 : -1) * (0.24 + Math.random() * 0.14);
              const l = Math.hypot(nx, nz);
              nx /= l;
              nz /= l;
            }
            ball.x = post.x + nx * (minDist + 0.015);
            ball.z = post.z + nz * (minDist + 0.015);

            const vn = ball.vx * nx + ball.vz * nz;
            if (vn < 0) {
              this.applySpinningBounce(ball, nx, nz, post.restitution, 0.34);
              if (post.isKicker) {
                // Upper-left lively curve kicker ensures balls NEVER stall near top-left!
                const minKick = 17.5 + Math.random() * 5.0;
                const spdAfter = Math.hypot(ball.vx, ball.vz);
                if (spdAfter < minKick) {
                  ball.vx = Math.max(8, nx * minKick) + (Math.random() - 0.3) * 5;
                  ball.vz = Math.max(6, nz * minKick) + Math.random() * 4;
                }
              }
              post.hitFlash = 1.0;
              if (Math.abs(vn) > 3.5 || post.isKicker) {
                events.push({
                  type: 'rubber_post',
                  x: post.x,
                  z: post.z,
                  index: post.id,
                  intensity: Math.min(1.3, Math.abs(vn) / 14),
                });
              }
            }
          }
        }

        // 7. Momentum-Preserving Pop Bumpers (tangential glide + spin + coil micro-variance!)
        for (const bumper of this.bumpers) {
          const dx = ball.x - bumper.x;
          const dz = ball.z - bumper.z;
          const dist = Math.hypot(dx, dz);
          const minDist = ball.radius + bumper.radius;
          if (dist < minDist && dist > 1e-5) {
            // Subtle ±4° physical ring deflection variance
            const jitterAng = (Math.random() - 0.5) * 0.14;
            const c = Math.cos(jitterAng);
            const si = Math.sin(jitterAng);
            const rnx = dx / dist;
            const rnz = dz / dist;
            const nx = rnx * c - rnz * si;
            const nz = rnx * si + rnz * c;

            ball.x = bumper.x + rnx * (minDist + 0.02);
            ball.z = bumper.z + rnz * (minDist + 0.02);

            // Preserve 42% of tangential incoming velocity so glancing hits ricochet organically!
            const tx = -nz;
            const tz = nx;
            const vt = ball.vx * tx + ball.vz * tz;
            const baseKick = this.waveBoostActive ? 29.5 : this.activePup === 'zuma' ? 24.5 : 21.5;
            const kick = baseKick + (Math.random() - 0.5) * 4.2;

            ball.vx = nx * kick + tx * vt * 0.42;
            ball.vz = nz * kick + tz * vt * 0.42;
            ball.spin += (vt * 0.45) + (Math.random() - 0.5) * 6;
            bumper.hitFlash = 1.0;
            events.push({
              type: 'bumper',
              x: bumper.x,
              z: bumper.z,
              index: bumper.id,
              pupId: bumper.pupId,
              intensity: this.waveBoostActive ? 1.45 : 1.0,
            });
          }
        }

        // 8. Center Paw Saver Post (Pup Mode / Rubble Shield!)
        if (this.centerSaverActive) {
          const cx = PLAYFIELD_CX;
          const cz = 18.25;
          const dx = ball.x - cx;
          const dz = ball.z - cz;
          const dist = Math.hypot(dx, dz);
          const minDist = ball.radius + this.centerSaverRadius;
          if (dist < minDist && dist > 1e-5) {
            const nx = dx / dist;
            const nz = Math.min(-0.6, dz / dist);
            const len = Math.hypot(nx, nz);
            ball.x = cx + (nx / len) * (minDist + 0.05);
            ball.z = cz + (nz / len) * (minDist + 0.05);
            const spread = (Math.random() - 0.5) * 14;
            ball.vx = (nx / len) * 17 + spread;
            ball.vz = -(22 + Math.random() * 5.5);
            ball.spin = (Math.random() - 0.5) * 12;
            this.centerSaverFlash = 1.0;
            events.push({ type: 'center_save', x: cx, z: cz });
          }
        }

        // 9. Outlane Kickback Springs (Pup Mode / Rocky Recycle Power!)
        if (this.outlaneKickbackActive && !ball.inShooterLane) {
          const boost = this.activePup === 'rocky' || this.superRecycleActive ? 36 : 30;
          if (ball.x < -9.7 && ball.z > 14.3 && ball.z < 16.4 && ball.vz > 0) {
            ball.z = 14.2;
            ball.vz = -(boost + Math.random() * 5);
            ball.vx = 3.5 + Math.random() * 4.5;
            ball.spin = 10;
            this.leftKickbackFlash = 1.0;
            events.push({ type: 'kickback', x: -10.55, z: 15.0 });
          } else if (ball.x > 7.6 && ball.x < 9.35 && ball.z > 14.3 && ball.z < 16.4 && ball.vz > 0) {
            ball.z = 14.2;
            ball.vz = -(boost + Math.random() * 5);
            ball.vx = -(3.5 + Math.random() * 4.5);
            ball.spin = -10;
            this.rightKickbackFlash = 1.0;
            events.push({ type: 'kickback', x: 8.45, z: 15.0 });
          }
        }

        // 10. Humdinger Kitten Drop Targets (mid-left bank)
        for (const dtgt of this.dropTargets) {
          if (dtgt.down) continue;
          const dx = ball.x - dtgt.x;
          const dz = ball.z - dtgt.z;
          const dist = Math.hypot(dx, dz);
          if (dist < ball.radius + 0.72) {
            dtgt.down = true;
            dtgt.hitFlash = 1.0;
            ball.vx = Math.abs(ball.vx) * 0.65 + 10.5 + Math.random() * 4;
            ball.vz = ball.vz * 0.55 + (Math.random() - 0.5) * 7;
            ball.spin += (Math.random() - 0.5) * 10;
            events.push({ type: 'drop_target', x: dtgt.x, z: dtgt.z, index: dtgt.id });
            if (this.dropTargets.every((t) => t.down)) {
              this.dropBankResetTimer = 1.8;
              events.push({ type: 'drop_bank_clear', x: dtgt.x, z: dtgt.z });
            }
          }
        }

        // 11. Right-Side Bouncy Standup Paw Targets
        for (const st of this.standupTargets) {
          const dx = ball.x - st.x;
          const dz = ball.z - st.z;
          const dist = Math.hypot(dx, dz);
          if (dist < ball.radius + 0.55 && dx < 0.25) {
            ball.x = st.x - (ball.radius + 0.56);
            ball.vx = -(Math.abs(ball.vx) * 0.75 + 11.5 + Math.random() * 4.5);
            ball.vz = ball.vz * 0.65 + (Math.random() - 0.5) * 8;
            ball.spin -= (Math.random() - 0.5) * 12;
            const wasLit = st.lit;
            st.lit = true;
            st.hitFlash = 1.0;
            if (!wasLit || Math.random() < 0.5) {
              events.push({ type: 'standup_target', x: st.x, z: st.z, index: st.id });
            }
            if (!wasLit && this.standupTargets.every((t) => t.lit)) {
              this.standupResetTimer = 1.8;
              events.push({ type: 'standup_bank_clear', x: st.x, z: st.z });
            }
          }
        }

        // 12. P-A-W Upper Rollover Lanes (+ Golden Skill Shot + Chase Turbo Boost!)
        for (const r of this.rollovers) {
          if (r.cooldown <= 0 && Math.abs(ball.x - r.x) < 1.15 && Math.abs(ball.z - r.z) < 0.85) {
            r.cooldown = 0.65;
            r.lit = true;
            if (this.activePup === 'chase') {
              // Chase's passive Siren Turbo lane boost!
              ball.vz += 6.5;
              ball.vx += (Math.random() - 0.5) * 4;
            }
            if (r.skillShot) {
              r.skillShot = false;
              events.push({ type: 'skill_shot', x: r.x, z: r.z, index: r.id });
            } else {
              events.push({ type: 'rollover', x: r.x, z: r.z, index: r.id });
            }
            if (this.rollovers.every((lane) => lane.lit)) {
              events.push({ type: 'rollover_complete', x: PLAYFIELD_CX, z: -15.2 });
              for (const lane of this.rollovers) lane.lit = false;
            }
          }
        }

        // 13. Ryder's Rescue Scoop (Kickout Saucer Mystery Hole!)
        if (
          !ball.inShooterLane &&
          this.scoopCooldown <= 0 &&
          !this.scoopOccupied &&
          Math.hypot(ball.x - SCOOP_POS.x, ball.z - SCOOP_POS.z) < SCOOP_POS.radius &&
          Math.hypot(ball.vx, ball.vz) < 29
        ) {
          ball.inScoopTimer = 0.68;
          ball.vx = 0;
          ball.vz = 0;
          ball.spin = 0;
          this.scoopOccupied = true;
          this.scoopFlash = 1.0;
          events.push({ type: 'scoop_capture', x: SCOOP_POS.x, z: SCOOP_POS.z });
          continue;
        }

        // 14. Skye's Helicopter Spinner Gate (right orbit lane)
        if (!ball.inShooterLane && ball.x > 5.3 && ball.x < 9.1 && Math.abs(ball.z + 2.0) < 0.65) {
          const spd = Math.abs(ball.vz);
          const mult = this.activePup === 'skye' ? 2.6 : 1.9;
          if (spd > 3.5 && Math.abs(this.spinnerVel) < spd * mult) {
            this.spinnerVel = (ball.vz < 0 ? 1 : -1) * Math.min(62, spd * mult);
          }
          if (this.activePup === 'chase' && ball.vz < -4) {
            ball.vz -= 4.5; // Chase orbit turbo!
          }
        }

        // 15. Lookout Tower Spiral Ramp Entry
        if (
          !ball.inShooterLane &&
          ball.vz < -8.0 &&
          Math.hypot(ball.x - -7.8, ball.z - -9.6) < 1.85
        ) {
          ball.onRamp = true;
          ball.rampT = 0;
          ball.vx = 0;
          ball.vz = 0;
          events.push({ type: 'ramp_enter', x: -7.8, z: -9.6 });
        }
      }

      // Ball-to-Ball elastic collisions during Multiball!
      for (let i = 0; i < this.balls.length; i++) {
        for (let j = i + 1; j < this.balls.length; j++) {
          const a = this.balls[i];
          const b = this.balls[j];
          if (a.onRamp || b.onRamp || a.inScoopTimer > 0 || b.inScoopTimer > 0) continue;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const dist = Math.hypot(dx, dz);
          const minDist = a.radius + b.radius;
          if (dist < minDist && dist > 1e-5) {
            const nx = dx / dist;
            const nz = dz / dist;
            const overlap = (minDist - dist) * 0.5;
            a.x -= nx * overlap;
            a.z -= nz * overlap;
            b.x += nx * overlap;
            b.z += nz * overlap;

            const rvx = b.vx - a.vx;
            const rvz = b.vz - a.vz;
            const vn = rvx * nx + rvz * nz;
            if (vn < 0) {
              const imp = -vn * 0.94;
              a.vx -= imp * nx;
              a.vz -= imp * nz;
              b.vx += imp * nx;
              b.vz += imp * nz;
            }
          }
        }
      }
    }

    // Update trails, fast displacement anti-stuck safeguard, and drain checks
    const remaining: BallEntity[] = [];
    for (const ball of this.balls) {
      ball.trail.unshift({ x: ball.x, y: ball.y, z: ball.z });
      if (ball.trail.length > 14) ball.trail.pop();

      if (!ball.inShooterLane && !ball.onRamp && ball.inScoopTimer <= 0) {
        const anchor = this.ballAnchors.get(ball.id);
        if (!anchor) {
          this.ballAnchors.set(ball.id, { x: ball.x, z: ball.z });
        } else {
          const moved = Math.hypot(ball.x - anchor.x, ball.z - anchor.z);
          if (moved < 0.95 && ball.z < 16.5) {
            ball.stuckTimer += dt;
            if (ball.stuckTimer > 0.75) {
              const dx = PLAYFIELD_CX - ball.x;
              const dz = -4.0 - ball.z;
              const len = Math.max(0.5, Math.hypot(dx, dz));
              ball.x += (dx / len) * 1.15;
              ball.z += (dz / len) * 0.65;
              ball.vx = (dx / len) * 16 + (Math.random() - 0.5) * 6;
              ball.vz = (dz / len) * 10 + 6;
              ball.stuckTimer = 0;
              this.ballAnchors.set(ball.id, { x: ball.x, z: ball.z });
            }
          } else {
            this.ballAnchors.set(ball.id, { x: ball.x, z: ball.z });
            ball.stuckTimer = 0;
          }
        }
      }

      if (ball.z > 22.0) {
        this.ballAnchors.delete(ball.id);
        events.push({ type: 'ball_drain', x: ball.x, z: ball.z, ballId: ball.id });
      } else {
        remaining.push(ball);
      }
    }
    this.balls = remaining;

    return events;
  }

  private resolveAnalyticalTopArch(ball: BallEntity, events: PhysicsEvent[]): void {
    // Exact smooth inner ellipse for the top cabinet dome: (x / Rx)^2 + ((z + 12) / Rz)^2 <= 1
    const Rx = 11.5 - ball.radius;
    const Rz = 9.5 - ball.radius;
    const dz = ball.z + 12.0; // negative in top dome
    const ex = ball.x / Rx;
    const ez = dz / Rz;
    const q = ex * ex + ez * ez;

    if (q > 1.0) {
      const invSqrt = 1 / Math.sqrt(q);
      ball.x = ex * invSqrt * Rx;
      ball.z = -12.0 + ez * invSqrt * Rz;

      // Exact analytical inward normal of the ellipse
      let nx = -ball.x / (Rx * Rx);
      let nz = -(ball.z + 12.0) / (Rz * Rz);
      const len = Math.hypot(nx, nz);
      if (len > 1e-6) {
        nx /= len;
        nz /= len;
        const vn = ball.vx * nx + ball.vz * nz;
        if (vn < 0) {
          // Smooth low-friction steel rail glide so launched balls wrap gracefully around the arch!
          this.applySpinningBounce(ball, nx, nz, 0.72, 0.06);
          if (Math.abs(vn) > 9.0) {
            events.push({ type: 'wall_hit', x: ball.x, z: ball.z, intensity: Math.abs(vn) });
          }
        }
      }
    }
  }

  private applySpinningBounce(
    ball: BallEntity,
    nx: number,
    nz: number,
    restitution: number,
    friction: number,
    surfVx = 0,
    surfVz = 0
  ): void {
    const rvx = ball.vx - surfVx;
    const rvz = ball.vz - surfVz;
    const vn = rvx * nx + rvz * nz;
    if (vn >= 0) return;

    const jn = -(1 + restitution) * vn;
    ball.vx += jn * nx;
    ball.vz += jn * nz;

    // Tangential rubber friction + spin (English) transfer!
    const tx = -nz;
    const tz = nx;
    const vt = rvx * tx + rvz * tz - ball.spin * ball.radius;
    const maxJt = friction * Math.abs(jn);
    const jt = Math.max(-maxJt, Math.min(maxJt, -vt * 0.42));
    ball.vx += jt * tx;
    ball.vz += jt * tz;
    ball.spin -= (jt / Math.max(0.3, ball.radius)) * 1.45;
  }

  private stepFlipper(fl: FlipperState, dt: number): void {
    const target = fl.pressed ? fl.activeAngle : fl.restAngle;
    const diff = target - fl.angle;
    const speed = fl.pressed ? 25.5 : 15.5;
    const maxStep = speed * dt;
    const prev = fl.angle;
    if (Math.abs(diff) <= maxStep) {
      fl.angle = target;
    } else {
      fl.angle += Math.sign(diff) * maxStep;
    }
    fl.angularVelocity = (fl.angle - prev) / dt;
  }

  private resolveBallSegment(ball: BallEntity, seg: Segment, events: PhysicsEvent[]): void {
    const abx = seg.x2 - seg.x1;
    const abz = seg.z2 - seg.z1;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 1e-6) return;
    const t = Math.max(0, Math.min(1, ((ball.x - seg.x1) * abx + (ball.z - seg.z1) * abz) / lenSq));
    const cx = seg.x1 + abx * t;
    const cz = seg.z1 + abz * t;
    const dx = ball.x - cx;
    const dz = ball.z - cz;
    const dist = Math.hypot(dx, dz);
    const minDist = ball.radius + 0.16;

    if (dist < minDist && dist > 1e-6) {
      const nx = dx / dist;
      const nz = dz / dist;
      ball.x = cx + nx * minDist;
      ball.z = cz + nz * minDist;

      const vn = ball.vx * nx + ball.vz * nz;
      if (vn < 0) {
        if (seg.isSlingshot && Math.abs(vn) > 2.0) {
          // Momentum-preserving lively slingshot kick with realistic spin!
          const tx = -nz;
          const tz = nx;
          const vt = ball.vx * tx + ball.vz * tz;
          const kick = 21.5 + (Math.random() - 0.5) * 4.5;
          ball.vx = nx * kick + tx * vt * 0.52;
          ball.vz = nz * kick + tz * vt * 0.52 - 3.0;
          ball.spin += vt * 0.6 + (Math.random() - 0.5) * 8;
          if (cx < PLAYFIELD_CX) this.slingshotFlashL = 1;
          else this.slingshotFlashR = 1;
          events.push({ type: 'slingshot', x: cx, z: cz, intensity: 1 });
        } else {
          this.applySpinningBounce(ball, nx, nz, seg.restitution, seg.friction);
          if (Math.abs(vn) > 6.5) {
            events.push({ type: 'wall_hit', x: cx, z: cz, intensity: Math.abs(vn) });
          }
        }
      }
    }
  }

  private resolveBallFlipper(ball: BallEntity, fl: FlipperState): void {
    const cosA = Math.cos(fl.angle);
    const sinA = Math.sin(fl.angle);
    const tipX = fl.pivotX + cosA * fl.length;
    const tipZ = fl.pivotZ + sinA * fl.length;

    const abx = tipX - fl.pivotX;
    const abz = tipZ - fl.pivotZ;
    const lenSq = abx * abx + abz * abz;
    const t = Math.max(0, Math.min(1, ((ball.x - fl.pivotX) * abx + (ball.z - fl.pivotZ) * abz) / lenSq));
    const cx = fl.pivotX + abx * t;
    const cz = fl.pivotZ + abz * t;
    const flRadius = fl.baseRadius * (1 - t) + fl.tipRadius * t;

    const dx = ball.x - cx;
    const dz = ball.z - cz;
    const dist = Math.hypot(dx, dz);
    const minDist = ball.radius + flRadius;

    if (dist < minDist && dist > 1e-6) {
      const nx = dx / dist;
      const nz = dz / dist;
      ball.x = cx + nx * (minDist + 0.01);
      ball.z = cz + nz * (minDist + 0.01);

      // Exact physical bat velocity at contact point (v = omega x r)
      const rx = cx - fl.pivotX;
      const rz = cz - fl.pivotZ;
      const surfVx = -fl.angularVelocity * rz;
      const surfVz = fl.angularVelocity * rx;

      const rvx = ball.vx - surfVx;
      const rvz = ball.vz - surfVz;
      const vn = rvx * nx + rvz * nz;

      if (vn < 0) {
        const isFlippingUp =
          (fl.side === 'left' && fl.angularVelocity < -1.0) ||
          (fl.side === 'right' && fl.angularVelocity > 1.0);

        const restitution = isFlippingUp ? 0.56 : 0.28;
        this.applySpinningBounce(ball, nx, nz, restitution, 0.36, surfVx, surfVz);

        if (isFlippingUp) {
          // TRUE CONTINUOUS ~85° AIMING FAN!
          // Base/early hit = sharp near-side backhand; mid-bat = center; late tip = steep cross-table snipe!
          const sideSign = fl.side === 'left' ? 1 : -1;
          const aimSweep = sideSign * (t - 0.5) * 1.18; // sweeps from ~-25° (near backhand) to ~+45° (cross-table tip!)
          const cosS = Math.cos(aimSweep);
          const sinS = Math.sin(aimSweep);
          // Rotate upward normal (-sin(fl.angle), -cos(fl.angle)) smoothly by aimSweep
          const shotDirX = nx * cosS - nz * sinS;
          const shotDirZ = Math.min(-0.35, nx * sinS + nz * cosS);
          const sLen = Math.hypot(shotDirX, shotDirZ);
          const leverage = 0.58 + t * 0.68;
          const batSpeed = 24.5 * leverage + (Math.random() - 0.5) * 1.6;
          ball.vx = ball.vx * 0.28 + (shotDirX / sLen) * batSpeed + surfVx * 0.14;
          ball.vz = ball.vz * 0.2 + (shotDirZ / sLen) * batSpeed + surfVz * 0.14;
          // Impart authentic rolling English spin from the rubber flipper bat!
          const tx = -nz;
          const tz = nx;
          const tangentialRoll = ball.vx * tx + ball.vz * tz;
          ball.spin += tangentialRoll * 0.55 + (fl.side === 'left' ? -5 : 5) * t;
        }
      }
    }
  }

  public getMaxBallSpeed(): number {
    let maxS = 0;
    for (const b of this.balls) {
      if (b.onRamp || b.inShooterLane || b.inScoopTimer > 0) continue;
      const s = Math.hypot(b.vx, b.vz);
      if (s > maxS) maxS = s;
    }
    return maxS;
  }
}
