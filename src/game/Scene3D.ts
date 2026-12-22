import * as THREE from 'three';
import { PUP_MAP, PUPS } from './catalog';
import {
  BALL_RADIUS,
  PinballPhysics,
  PLAYFIELD_CX,
  SCOOP_POS,
  SHOOTER_REST_Z,
  SHOOTER_X,
  WHIRLPOOL_POS,
} from './physics';
import {
  createBallSkinMaterial,
  createBumperCapTexture,
  createPlayfieldTexture,
  createWhirlpoolTexture,
} from './textures';
import type { BallSkinId, LightingTheme, MissionState, PupId } from './types';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  rotSpeed: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

export class PinballScene3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private ambientLight!: THREE.HemisphereLight;
  private dirLight!: THREE.DirectionalLight;
  private rimLight!: THREE.PointLight;
  private neonAccentLights: THREE.PointLight[] = [];
  private railLedMat!: THREE.MeshStandardMaterial;

  private ballMeshes = new Map<number, THREE.Mesh>();
  private ballTrailMeshes = new Map<number, THREE.Mesh[]>();
  private ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 24, 24);
  private trailGeo = new THREE.SphereGeometry(BALL_RADIUS * 0.45, 10, 10);
  private ballMaterial: THREE.MeshStandardMaterial;
  private currentSkin: BallSkinId = 'chrome';

  private leftFlipperGroup!: THREE.Group;
  private rightFlipperGroup!: THREE.Group;
  private plungerGroup!: THREE.Group;
  private plungerSpring!: THREE.Mesh;
  private centerSaverGroup!: THREE.Group;
  private centerSaverMat!: THREE.MeshStandardMaterial;
  private leftKickbackMesh!: THREE.Mesh;
  private rightKickbackMesh!: THREE.Mesh;
  private slingMatL!: THREE.MeshStandardMaterial;
  private slingMatR!: THREE.MeshStandardMaterial;

  private bumperGroups: Array<{ group: THREE.Group; ringMat: THREE.MeshStandardMaterial; light: THREE.PointLight }> = [];
  private postMeshes: Array<{ group: THREE.Group; ringMat: THREE.MeshStandardMaterial }> = [];
  private dropTargetMeshes: THREE.Mesh[] = [];
  private standupMeshes: Array<{ mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }> = [];
  private rolloverMats: THREE.MeshStandardMaterial[] = [];
  private skillShotRing!: THREE.Mesh;
  private spinnerRotor!: THREE.Group;
  private lookoutBeacon!: THREE.Group;

  // New Chaos Furniture & Pup Visual Props!
  private whirlpoolDisc!: THREE.Mesh;
  private whirlpoolRimMat!: THREE.MeshStandardMaterial;
  private scoopRimMat!: THREE.MeshStandardMaterial;
  private scoopLight!: THREE.PointLight;
  private chaseBeamMesh!: THREE.Mesh;

  private pupFigures = new Map<PupId, { group: THREE.Group; baseY: number; cheerTimer: number }>();
  private skyeCopter!: THREE.Group;
  private skyeRotor!: THREE.Group;
  private copterAnimTimer = 0;

  private missionArrows: Record<MissionState['targetZone'], THREE.Group> = {
    ramp: new THREE.Group(),
    targets: new THREE.Group(),
    bumpers: new THREE.Group(),
    spinner: new THREE.Group(),
  };

  private particles: Particle[] = [];
  private shockRings: ShockRing[] = [];
  private particleGeo = new THREE.OctahedronGeometry(0.28, 0);
  private ringGeo = new THREE.RingGeometry(0.55, 0.9, 28);

  private shakeTimer = 0;
  private shakeIntensity = 0;
  private nudgeOffsetX = 0;
  private baseCamPos = new THREE.Vector3(0, 44.5, 31.5);
  private baseCamLook = new THREE.Vector3(0, 0.4, -0.8);
  private clockTime = 0;
  private activePup: PupId = 'chase';
  private activePupColor = new THREE.Color(0x1d6bff);
  private powerActiveVisual = false;

  constructor(container: HTMLElement, physics: PinballPhysics) {
    this.container = container;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1174d4);

    this.camera = new THREE.PerspectiveCamera(44, 1, 0.5, 180);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.ballMaterial = createBallSkinMaterial('chrome');

    this.setupLights();
    this.buildCabinetAndPlayfield(physics);
    this.buildLookoutTowerAndSpiralRamp(physics);
    this.buildInteractiveElements(physics);
    this.buildPupFigures();
    this.buildSkyeHelicopter();
    this.buildMissionArrows();

    this.applyLighting('day');
    this.resize();
  }

  private setupLights(): void {
    this.ambientLight = new THREE.HemisphereLight(0xdbeafe, 0x1e3a8a, 1.15);
    this.scene.add(this.ambientLight);

    this.dirLight = new THREE.DirectionalLight(0xfffbeb, 1.45);
    this.dirLight.position.set(14, 34, 16);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.left = -20;
    this.dirLight.shadow.camera.right = 20;
    this.dirLight.shadow.camera.top = 28;
    this.dirLight.shadow.camera.bottom = -28;
    this.dirLight.shadow.bias = -0.001;
    this.scene.add(this.dirLight);

    this.rimLight = new THREE.PointLight(0x38bdf8, 1.2, 65);
    this.rimLight.position.set(-14, 18, -18);
    this.scene.add(this.rimLight);

    const l1 = new THREE.PointLight(0x1d6bff, 0.5, 30);
    l1.position.set(-6, 7, 8);
    const l2 = new THREE.PointLight(0xff5eb8, 0.5, 30);
    l2.position.set(6, 7, -6);
    this.scene.add(l1, l2);
    this.neonAccentLights.push(l1, l2);
  }

  private buildCabinetAndPlayfield(physics: PinballPhysics): void {
    const deckTex = createPlayfieldTexture();
    const deckMat = new THREE.MeshStandardMaterial({
      map: deckTex,
      roughness: 0.24,
      metalness: 0.08,
    });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(23.4, 1.2, 44.6), deckMat);
    deck.position.set(0, -0.6, 0.2);
    deck.receiveShadow = true;
    this.scene.add(deck);

    const cabMat = new THREE.MeshStandardMaterial({ color: 0x0b5ed7, roughness: 0.35, metalness: 0.15 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xff384c, roughness: 0.3, metalness: 0.2 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffc107, roughness: 0.25, metalness: 0.65 });
    this.railLedMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x1d6bff,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.5, 34), cabMat);
    leftWall.position.set(-12.15, 0.7, 3.8);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    this.scene.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.5, 34), cabMat);
    rightWall.position.set(12.15, 0.7, 3.8);
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;
    this.scene.add(rightWall);

    const ledL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 30), this.railLedMat);
    ledL.position.set(-11.55, 1.15, 3.2);
    const ledR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 32), this.railLedMat);
    ledR.position.set(11.55, 1.15, 4.0);
    this.scene.add(ledL, ledR);

    const frontApronL = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.8, 1.4), trimMat);
    frontApronL.position.set(-7.6, 0.5, 21.6);
    frontApronL.rotation.y = 0.25;
    const frontApronR = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.8, 1.4), trimMat);
    frontApronR.position.set(6.2, 0.5, 21.6);
    frontApronR.rotation.y = -0.25;
    this.scene.add(frontApronL, frontApronR);

    // Smooth Top Curved Arch Rim (matches analytical ellipse!)
    const archPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI;
      archPts.push(new THREE.Vector3(Math.cos(a) * 12.0, 0.9, -12.0 - Math.sin(a) * 10.0));
    }
    const archCurve = new THREE.CatmullRomCurve3(archPts);
    const archMesh = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 48, 0.65, 10, false), cabMat);
    archMesh.castShadow = true;
    this.scene.add(archMesh);

    const archGlow = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 48, 0.22, 8, false), goldMat);
    archGlow.position.y = 0.65;
    this.scene.add(archGlow);

    const divider = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.5, 30.8), trimMat);
    divider.position.set(9.4, 0.65, 4.9);
    divider.castShadow = true;
    this.scene.add(divider);

    const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.18 });
    const addRail = (x1: number, z1: number, x2: number, z2: number, h = 0.72) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, h, len), railMat);
      mesh.position.set((x1 + x2) / 2, h / 2, (z1 + z2) / 2);
      mesh.rotation.y = Math.atan2(dx, dz);
      mesh.castShadow = true;
      this.scene.add(mesh);
    };

    // Inlane guides
    addRail(-9.65, 9.2, -9.65, 13.9, 0.85);
    addRail(-9.65, 13.9, physics.leftFlipper.pivotX, physics.leftFlipper.pivotZ, 0.85);
    addRail(7.55, 9.2, 7.55, 13.9, 0.85);
    addRail(7.55, 13.9, physics.rightFlipper.pivotX, physics.rightFlipper.pivotZ, 0.85);

    // Drain aprons
    addRail(-11.5, 16.5, PLAYFIELD_CX - 3.6, 20.6, 1.0);
    addRail(9.4, 16.5, PLAYFIELD_CX + 3.6, 20.6, 1.0);

    // P-A-W Upper Lane Dividers
    addRail(-5.7, -15.4, -5.7, -11.8, 0.9);
    addRail(-2.6, -16.6, -2.6, -13.6, 0.9);
    addRail(0.5, -16.6, 0.5, -13.6, 0.9);
    addRail(3.6, -16.6, 3.6, -13.6, 0.9);

    // Right orbit inner guide
    addRail(5.0, -9.2, 5.2, -3.5, 0.95);
    addRail(5.2, -3.5, 5.0, 4.4, 0.95);

    // Plunger Spring Assembly
    this.plungerGroup = new THREE.Group();
    this.plungerGroup.position.set(SHOOTER_X, 0.6, SHOOTER_REST_Z + 0.6);
    const plungerHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.65, 0.5, 16),
      new THREE.MeshStandardMaterial({ color: 0xff384c, roughness: 0.3 })
    );
    plungerHead.rotation.x = Math.PI / 2;
    plungerHead.position.z = -0.8;
    const plungerRod = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 2.4, 12), railMat);
    plungerRod.rotation.x = Math.PI / 2;
    plungerRod.position.z = 0.5;
    this.plungerSpring = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 1.8, 12, 6, true),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.25, wireframe: true })
    );
    this.plungerSpring.rotation.x = Math.PI / 2;
    this.plungerSpring.position.z = 0.35;
    this.plungerGroup.add(plungerHead, plungerRod, this.plungerSpring);
    this.scene.add(this.plungerGroup);

    const deckExtMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.4 });
    const platL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 20), deckExtMat);
    platL.position.set(-13.4, 0.2, -2.0);
    const platR = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 20), deckExtMat);
    platR.position.set(13.2, 0.2, -2.0);
    this.scene.add(platL, platR);
  }

  private buildLookoutTowerAndSpiralRamp(physics: PinballPhysics): void {
    const tower = new THREE.Group();
    tower.position.set(PLAYFIELD_CX, 0, -19.8);

    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25, metalness: 0.15 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.55,
      roughness: 0.12,
      metalness: 0.3,
    });
    const redMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.22,
      roughness: 0.26,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.4,
      metalness: 0.55,
      roughness: 0.25,
    });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.1, 1.4, 24), blueMat);
    base.position.y = 0.7;
    base.castShadow = true;
    tower.add(base);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.75, 6.2, 24), whiteMat);
    shaft.position.y = 4.2;
    shaft.castShadow = true;
    tower.add(shaft);

    const deckRing = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.5, 1.1, 28), blueMat);
    deckRing.position.y = 7.4;
    deckRing.castShadow = true;
    tower.add(deckRing);

    const windows = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 2.85, 1.4, 28), glassMat);
    windows.position.y = 8.55;
    tower.add(windows);

    const roof = new THREE.Mesh(
      new THREE.SphereGeometry(3.15, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
      redMat
    );
    roof.position.y = 9.1;
    roof.castShadow = true;
    tower.add(roof);

    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.25, 18), goldMat);
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, 7.4, 3.05);
    tower.add(badge);

    // Warm tower glow so roof shines even in Neon Night Mode!
    const towerGlow = new THREE.PointLight(0xfff176, 0.9, 18);
    towerGlow.position.set(0, 10.5, 3.5);
    tower.add(towerGlow);

    this.lookoutBeacon = new THREE.Group();
    this.lookoutBeacon.position.set(0, 12.4, 0);
    const beaconDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 16, 16),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 1.5,
      })
    );
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam1 = new THREE.Mesh(new THREE.ConeGeometry(1.4, 5.5, 12, 1, true), beamMat);
    beam1.rotation.z = Math.PI / 2;
    beam1.position.x = 2.8;
    const beam2 = beam1.clone();
    beam2.rotation.z = -Math.PI / 2;
    beam2.position.x = -2.8;
    this.lookoutBeacon.add(beaconDome, beam1, beam2);
    tower.add(this.lookoutBeacon);

    this.scene.add(tower);

    // 3D Translucent Spiral Slide Ramp
    const rampPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 54; i++) {
      const p = physics.getRampPosition(i / 54);
      rampPts.push(new THREE.Vector3(p.x, p.y - 0.35, p.z));
    }
    const rampCurve = new THREE.CatmullRomCurve3(rampPts);
    const slideMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.62,
      roughness: 0.15,
      metalness: 0.1,
    });
    const slideTube = new THREE.Mesh(new THREE.TubeGeometry(rampCurve, 80, 0.72, 10, false), slideMat);
    this.scene.add(slideTube);

    const slideRimMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      roughness: 0.2,
    });
    const slideRim = new THREE.Mesh(new THREE.TubeGeometry(rampCurve, 70, 0.12, 6, false), slideRimMat);
    slideRim.position.y = -0.58;
    this.scene.add(slideRim);

    const archGate = new THREE.Mesh(
      new THREE.TorusGeometry(1.55, 0.24, 10, 20, Math.PI),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.5,
        roughness: 0.25,
      })
    );
    archGate.position.set(-7.8, 0.2, -9.6);
    archGate.rotation.y = 0.55;
    this.scene.add(archGate);

    // Chase's Siren Tractor-Beam Funnel (visible when Chase's Power is active!)
    this.chaseBeamMesh = new THREE.Mesh(
      new THREE.ConeGeometry(2.6, 8.5, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.chaseBeamMesh.position.set(-6.6, 0.9, -5.8);
    this.chaseBeamMesh.rotation.x = Math.PI / 2;
    this.chaseBeamMesh.rotation.z = -0.32;
    this.chaseBeamMesh.visible = false;
    this.scene.add(this.chaseBeamMesh);
  }

  private buildInteractiveElements(physics: PinballPhysics): void {
    // 1. Tactile 3D Flippers
    const buildFlipper = (side: 'left' | 'right'): THREE.Group => {
      const grp = new THREE.Group();
      const shape = new THREE.Shape();
      const L = 3.6;
      shape.absarc(0, 0, 0.54, Math.PI * 0.5, Math.PI * 1.5, false);
      shape.absarc(L, 0, 0.36, -Math.PI * 0.5, Math.PI * 0.5, false);
      shape.closePath();

      const extrude = new THREE.ExtrudeGeometry(shape, {
        depth: 0.85,
        bevelEnabled: true,
        bevelThickness: 0.12,
        bevelSize: 0.08,
        bevelSegments: 3,
      });
      extrude.rotateX(Math.PI / 2);

      const mat = new THREE.MeshStandardMaterial({
        color: side === 'left' ? 0xff384c : 0x1d6bff,
        emissive: side === 'left' ? 0x7f1d1d : 0x1e3a8a,
        emissiveIntensity: 0.25,
        roughness: 0.22,
        metalness: 0.18,
      });
      const body = new THREE.Mesh(extrude, mat);
      body.position.y = 0.96;
      body.castShadow = true;

      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.45, 0.32, 16),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.6, roughness: 0.2 })
      );
      cap.position.y = 1.04;
      grp.add(body, cap);
      return grp;
    };

    this.leftFlipperGroup = buildFlipper('left');
    this.leftFlipperGroup.position.set(physics.leftFlipper.pivotX, 0, physics.leftFlipper.pivotZ);
    this.rightFlipperGroup = buildFlipper('right');
    this.rightFlipperGroup.position.set(physics.rightFlipper.pivotX, 0, physics.rightFlipper.pivotZ);
    this.scene.add(this.leftFlipperGroup, this.rightFlipperGroup);

    // 2. 3 Giant Glowing Paw Pop Bumpers
    const bumperConfigs = [
      { bg: '#1d6bff', ring: '#ffd43b' },
      { bg: '#ff384c', ring: '#ffffff' },
      { bg: '#ff5eb8', ring: '#fff176' },
    ];
    physics.bumpers.forEach((b, i) => {
      const grp = new THREE.Group();
      grp.position.set(b.x, 0, b.z);

      const cfg = bumperConfigs[i % bumperConfigs.length];
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(b.radius * 0.88, b.radius, 0.72, 24),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
      );
      base.position.y = 0.36;
      base.castShadow = true;

      const ringMat = new THREE.MeshStandardMaterial({
        color: b.colorHex,
        emissive: b.colorHex,
        emissiveIntensity: 0.65,
        roughness: 0.2,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(b.radius * 0.94, 0.22, 12, 28), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.78;

      const capTex = createBumperCapTexture(cfg.bg, cfg.ring);
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(b.radius * 0.98, b.radius * 0.85, 0.45, 24),
        [
          new THREE.MeshStandardMaterial({ color: b.colorHex, roughness: 0.28 }),
          new THREE.MeshStandardMaterial({ map: capTex, roughness: 0.2 }),
          new THREE.MeshStandardMaterial({ color: b.colorHex }),
        ]
      );
      cap.position.y = 1.08;
      cap.castShadow = true;

      const light = new THREE.PointLight(b.colorHex, 0.6, 8);
      light.position.set(0, 2.2, 0);

      grp.add(base, ring, cap, light);
      this.scene.add(grp);
      this.bumperGroups.push({ group: grp, ringMat, light });
    });

    // 3. 13 Bouncy Round Rubber-Ringed Posts (pinball chaos furniture!)
    const chromePostMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.8, roughness: 0.18 });
    for (const post of physics.rubberPosts) {
      const grp = new THREE.Group();
      grp.position.set(post.x, 0, post.z);

      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(post.radius * 0.62, post.radius * 0.68, 1.05, 16),
        chromePostMat
      );
      pillar.position.y = 0.52;
      pillar.castShadow = true;

      const ringMat = new THREE.MeshStandardMaterial({
        color: post.colorHex,
        emissive: post.colorHex,
        emissiveIntensity: post.isKicker ? 0.95 : 0.45,
        roughness: 0.35,
      });
      const rubberRing = new THREE.Mesh(
        new THREE.TorusGeometry(post.radius * 0.85, post.radius * 0.32, 10, 20),
        ringMat
      );
      rubberRing.rotation.x = Math.PI / 2;
      rubberRing.position.y = 0.58;

      const topCap = new THREE.Mesh(
        new THREE.SphereGeometry(post.radius * 0.62, 12, 10),
        ringMat
      );
      topCap.position.y = 1.02;

      grp.add(pillar, rubberRing, topCap);
      this.scene.add(grp);
      this.postMeshes.push({ group: grp, ringMat });
    }

    // 4. Adventure Bay Whirlpool Turntable (Spinning Disc in Mid-Field!)
    const whirlTex = createWhirlpoolTexture();
    this.whirlpoolDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(WHIRLPOOL_POS.radius, WHIRLPOOL_POS.radius, 0.12, 32),
      [
        new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25 }),
        new THREE.MeshStandardMaterial({
          map: whirlTex,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.3,
          roughness: 0.22,
        }),
        new THREE.MeshStandardMaterial({ color: 0x0284c7 }),
      ]
    );
    this.whirlpoolDisc.position.set(WHIRLPOOL_POS.x, 0.04, WHIRLPOOL_POS.z);
    this.scene.add(this.whirlpoolDisc);

    this.whirlpoolRimMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });
    const whirlRim = new THREE.Mesh(
      new THREE.TorusGeometry(WHIRLPOOL_POS.radius + 0.08, 0.11, 10, 36),
      this.whirlpoolRimMat
    );
    whirlRim.rotation.x = Math.PI / 2;
    whirlRim.position.set(WHIRLPOOL_POS.x, 0.12, WHIRLPOOL_POS.z);
    this.scene.add(whirlRim);

    // 5. Ryder's Rescue Scoop (Kickout Saucer Mystery Hole!)
    const scoopHole = new THREE.Mesh(
      new THREE.CylinderGeometry(SCOOP_POS.radius * 0.9, SCOOP_POS.radius * 0.72, 0.14, 24),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 })
    );
    scoopHole.position.set(SCOOP_POS.x, 0.02, SCOOP_POS.z);
    this.scene.add(scoopHole);

    this.scoopRimMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });
    const scoopRim = new THREE.Mesh(
      new THREE.TorusGeometry(SCOOP_POS.radius + 0.08, 0.18, 12, 26),
      this.scoopRimMat
    );
    scoopRim.rotation.x = Math.PI / 2;
    scoopRim.position.set(SCOOP_POS.x, 0.18, SCOOP_POS.z);
    this.scene.add(scoopRim);

    this.scoopLight = new THREE.PointLight(0xfacc15, 0.9, 8);
    this.scoopLight.position.set(SCOOP_POS.x, 1.5, SCOOP_POS.z);
    this.scene.add(this.scoopLight);

    // 6. Slingshots
    const buildSling = (pts: [number, number][], color: number) => {
      const shape = new THREE.Shape();
      shape.moveTo(pts[0][0], -pts[0][1]);
      shape.lineTo(pts[1][0], -pts[1][1]);
      shape.lineTo(pts[2][0], -pts[2][1]);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.95, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08 });
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.35,
        roughness: 0.25,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = 0.05;
      mesh.castShadow = true;
      this.scene.add(mesh);
      return mat;
    };
    this.slingMatL = buildSling([[-7.85, 9.6], [-7.85, 12.8], [-5.85, 13.7]], 0xffb800);
    this.slingMatR = buildSling([[5.75, 9.6], [5.75, 12.8], [3.75, 13.7]], 0x22c55e);

    // 7. Center Paw Saver Post
    this.centerSaverGroup = new THREE.Group();
    this.centerSaverGroup.position.set(PLAYFIELD_CX, 0, 18.25);
    this.centerSaverMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.35,
    });
    const saverPost = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 1.05, 20), this.centerSaverMat);
    saverPost.position.y = 0.52;
    saverPost.castShadow = true;
    const saverCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.78, 0.78, 0.15, 20),
      new THREE.MeshStandardMaterial({ map: createBumperCapTexture('#facc15', '#ffffff'), roughness: 0.2 })
    );
    saverCap.position.y = 1.08;
    this.centerSaverGroup.add(saverPost, saverCap);
    this.scene.add(this.centerSaverGroup);

    // 8. Outlane Green Recycle Kickback Pads
    const kbGeo = new THREE.BoxGeometry(1.5, 0.48, 0.72);
    const kbMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    this.leftKickbackMesh = new THREE.Mesh(kbGeo, kbMat.clone());
    this.leftKickbackMesh.position.set(-10.55, 0.25, 15.6);
    this.rightKickbackMesh = new THREE.Mesh(kbGeo, kbMat.clone());
    this.rightKickbackMesh.position.set(8.45, 0.25, 15.6);
    this.scene.add(this.leftKickbackMesh, this.rightKickbackMesh);

    // 9. Humdinger Kitten Drop Targets (Mid-left bank)
    const targetMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x7e22ce,
      emissiveIntensity: 0.55,
      roughness: 0.22,
    });
    for (const dtgt of physics.dropTargets) {
      const grp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.35, 1.55), targetMat.clone());
      grp.position.set(dtgt.x, 0.68, dtgt.z);
      grp.rotation.y = 0.28;
      grp.castShadow = true;
      const earGeo = new THREE.ConeGeometry(0.24, 0.42, 4);
      const ear1 = new THREE.Mesh(earGeo, targetMat);
      ear1.position.set(0, 0.84, -0.4);
      const ear2 = new THREE.Mesh(earGeo, targetMat);
      ear2.position.set(0, 0.84, 0.4);
      grp.add(ear1, ear2);
      this.scene.add(grp);
      this.dropTargetMeshes.push(grp);
    }

    // 10. Right-Wall Bouncy Standup Paw Targets!
    for (const st of physics.standupTargets) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.6,
        roughness: 0.2,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.25, 1.55), mat);
      mesh.position.set(st.x + 0.18, 0.64, st.z);
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.standupMeshes.push({ mesh, mat });
    }

    // 11. P-A-W Upper Rollover Lane Lights + Golden Skill Shot Halo!
    for (const r of physics.rollovers) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.35,
        roughness: 0.2,
      });
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.12, 18), mat);
      disc.position.set(r.x, 0.06, r.z);
      this.scene.add(disc);
      this.rolloverMats.push(mat);
    }
    this.skillShotRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.13, 10, 24),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 2.0,
      })
    );
    this.skillShotRing.rotation.x = Math.PI / 2;
    this.skillShotRing.position.set(-1.05, 0.35, -15.2);
    this.scene.add(this.skillShotRing);

    // 12. Skye's Helicopter Spinner Gate
    const spinArch = new THREE.Mesh(
      new THREE.TorusGeometry(1.75, 0.16, 8, 18, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0xff5eb8, roughness: 0.25 })
    );
    spinArch.position.set(7.2, 0.4, -2.0);
    this.scene.add(spinArch);

    this.spinnerRotor = new THREE.Group();
    this.spinnerRotor.position.set(7.2, 2.05, -2.0);
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xfff176,
      emissive: 0xfacc15,
      emissiveIntensity: 0.45,
      roughness: 0.2,
    });
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.45), bladeMat);
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 2.6), bladeMat);
    const hub = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xff5eb8, roughness: 0.25 })
    );
    this.spinnerRotor.add(blade1, blade2, hub);
    this.scene.add(this.spinnerRotor);
  }

  private buildPupFigures(): void {
    const furColors: Record<PupId, number> = {
      chase: 0x9a6235,
      marshall: 0xf8fafc,
      skye: 0xe6b88a,
      rubble: 0xd99b52,
      rocky: 0x94a3b8,
      zuma: 0x7c4a26,
    };

    for (const pup of PUPS) {
      const grp = new THREE.Group();
      const furMat = new THREE.MeshStandardMaterial({ color: furColors[pup.id], roughness: 0.45 });
      const suitMat = new THREE.MeshStandardMaterial({ color: pup.accentHex, roughness: 0.28 });
      const secMat = new THREE.MeshStandardMaterial({ color: pup.secondaryHex, roughness: 0.3 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2 });
      const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });

      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 0.7, 6, 12), suitMat);
      body.position.y = 1.05;
      body.castShadow = true;
      grp.add(body);

      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.65, 0.45), secMat);
      pack.position.set(0, 1.15, -0.5);
      grp.add(pack);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.68, 16, 16), furMat);
      head.position.y = 2.05;
      head.castShadow = true;
      grp.add(head);

      const snout = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), furMat);
      snout.scale.set(1.1, 0.85, 1.15);
      snout.position.set(0, 1.88, 0.56);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), darkMat);
      nose.position.set(0, 1.98, 0.84);
      grp.add(snout, nose);

      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), darkMat);
        eye.position.set(side * 0.26, 2.15, 0.58);
        const glint = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), whiteMat);
        glint.position.set(side * 0.29, 2.2, 0.69);
        grp.add(eye, glint);

        const isPointy = pup.id === 'chase' || pup.id === 'rocky';
        const ear = isPointy
          ? new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.62, 8), furMat)
          : new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.48, 4, 8), furMat);
        ear.position.set(side * 0.62, isPointy ? 2.55 : 1.95, -0.05);
        ear.rotation.z = side * (isPointy ? -0.35 : 0.35);
        grp.add(ear);
      }

      const hat = new THREE.Mesh(
        new THREE.SphereGeometry(0.62, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
        suitMat
      );
      hat.position.set(0, 2.22, 0);
      const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.14, 16, 1, false, -0.9, 1.8), secMat);
      visor.position.set(0, 2.34, 0.12);
      grp.add(hat, visor);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.11, 8, 16), secMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 1.48;
      grp.add(collar);

      const baseY = 0.68;
      grp.position.set(pup.station.x, baseY, pup.station.z);
      grp.rotation.y = pup.station.rotY;
      this.scene.add(grp);
      this.pupFigures.set(pup.id, { group: grp, baseY, cheerTimer: 0 });
    }
  }

  private buildSkyeHelicopter(): void {
    this.skyeCopter = new THREE.Group();
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xff5eb8, roughness: 0.24, metalness: 0.18 });
    const silverMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.75, roughness: 0.2 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.4,
      roughness: 0.1,
    });

    const cabin = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 16), pinkMat);
    cabin.scale.set(1, 0.85, 1.35);
    const windshield = new THREE.Mesh(new THREE.SphereGeometry(0.92, 14, 14), glassMat);
    windshield.position.set(0, 0.12, 0.45);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.35, 2.4, 10), pinkMat);
    tail.rotation.x = Math.PI / 2;
    tail.position.set(0, 0.1, -1.9);
    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.55), pinkMat);
    tailFin.position.set(0, 0.35, -2.95);

    this.skyeRotor = new THREE.Group();
    this.skyeRotor.position.set(0, 1.15, 0);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.08, 0.3), silverMat);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 4.2), silverMat);
    this.skyeRotor.add(b1, b2);

    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(1.6, 4.2, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffb8e0,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.set(0, -2.6, 0);

    this.skyeCopter.add(cabin, windshield, tail, tailFin, this.skyeRotor, beam);
    this.skyeCopter.visible = false;
    this.scene.add(this.skyeCopter);
  }

  private buildMissionArrows(): void {
    const makeChevron = (color: number) => {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0.85);
      shape.lineTo(0.75, -0.35);
      shape.lineTo(0.32, -0.35);
      shape.lineTo(0, 0.2);
      shape.lineTo(-0.32, -0.35);
      shape.lineTo(-0.75, -0.35);
      shape.closePath();
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      });
      return new THREE.Mesh(geo, mat);
    };

    const addLaneArrows = (
      zone: MissionState['targetZone'],
      positions: Array<[number, number, number]>,
      color: number
    ) => {
      const grp = this.missionArrows[zone];
      for (const [x, z, rotY] of positions) {
        const m = makeChevron(color);
        m.position.set(x, 0.16, z);
        m.rotation.y = rotY;
        grp.add(m);
      }
      this.scene.add(grp);
    };

    addLaneArrows('ramp', [[-6.2, -3.5, 0.3], [-6.8, -5.8, 0.3], [-7.4, -8.0, 0.3]], 0xfacc15);
    addLaneArrows('targets', [[-6.5, 1.5, 1.4], [-8.0, 2.0, 1.4]], 0xc084fc);
    addLaneArrows('bumpers', [[-1.05, 0.6, 0], [-1.05, -0.8, 0]], 0xff4d4f);
    addLaneArrows('spinner', [[6.2, 4.2, -0.15], [6.6, 1.8, -0.15], [7.0, -0.4, -0.15]], 0xff5eb8);
  }

  public setBallSkin(skin: BallSkinId): void {
    if (this.currentSkin === skin) return;
    this.currentSkin = skin;
    this.ballMaterial.dispose();
    this.ballMaterial = createBallSkinMaterial(skin);
    for (const mesh of this.ballMeshes.values()) {
      mesh.material = this.ballMaterial;
    }
  }

  public setActivePup(pupId: PupId): void {
    this.activePup = pupId;
    const pup = PUP_MAP[pupId];
    this.activePupColor.setHex(pup.accentHex);
    this.railLedMat.color.setHex(pup.accentHex);
    this.railLedMat.emissive.setHex(pup.accentHex);
    this.neonAccentLights[0].color.setHex(pup.accentHex);
    this.neonAccentLights[1].color.setHex(pup.secondaryHex);
    this.triggerPupCheer(pupId);
  }

  public setPowerActiveVisual(active: boolean): void {
    this.powerActiveVisual = active;
  }

  public triggerPupCheer(pupId: PupId): void {
    const entry = this.pupFigures.get(pupId);
    if (entry) entry.cheerTimer = 1.15;
  }

  public triggerAllPupsCheer(): void {
    for (const entry of this.pupFigures.values()) {
      entry.cheerTimer = 1.6;
    }
  }

  public triggerSkyeHelicopter(): void {
    this.copterAnimTimer = 1.6;
    this.skyeCopter.visible = true;
    this.triggerPupCheer('skye');
  }

  public triggerShake(intensity = 0.45, duration = 0.22): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  public triggerNudge(dirX: number): void {
    this.nudgeOffsetX = (dirX || (Math.random() > 0.5 ? 1 : -1)) * 0.85;
    this.triggerShake(0.32, 0.14);
  }

  public spawnBurst(x: number, z: number, colorHex: number, count = 14, y = 1.1): void {
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.75,
      roughness: 0.25,
    });
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 180) break;
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(x, y, z);
      const ang = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 11;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 5 + Math.random() * 9,
        vz: Math.sin(ang) * spd,
        life: 0,
        maxLife: 0.48 + Math.random() * 0.38,
        rotSpeed: (Math.random() - 0.5) * 14,
      });
    }
  }

  public spawnFireworks(): void {
    const colors = [0xff384c, 0x1d6bff, 0xfacc15, 0xff5eb8, 0x22c55e, 0x38bdf8];
    for (let i = 0; i < 4; i++) {
      const cx = (Math.random() - 0.5) * 16;
      const cz = -12 + Math.random() * 16;
      this.spawnBurst(cx, cz, colors[i % colors.length], 18, 3.2);
    }
  }

  public spawnShockwave(x: number, z: number, colorHex: number, maxScale = 3.2): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.22, z);
    this.scene.add(mesh);
    this.shockRings.push({ mesh, life: 0, maxLife: 0.38, maxScale });
  }

  public applyLighting(theme: LightingTheme): void {
    if (theme === 'day') {
      this.scene.background = new THREE.Color(0x1682e3);
      this.ambientLight.color.setHex(0xe0f2fe);
      this.ambientLight.groundColor.setHex(0x1d4ed8);
      this.ambientLight.intensity = 1.25;
      this.dirLight.color.setHex(0xfffbeb);
      this.dirLight.intensity = 1.5;
      this.rimLight.color.setHex(0x7dd3fc);
      this.rimLight.intensity = 0.9;
      this.railLedMat.emissiveIntensity = 0.95;
      this.neonAccentLights.forEach((l) => (l.intensity = 0.55));
    } else if (theme === 'sunset') {
      this.scene.background = new THREE.Color(0x5b216b);
      this.ambientLight.color.setHex(0xfed7aa);
      this.ambientLight.groundColor.setHex(0x4c1d95);
      this.ambientLight.intensity = 0.95;
      this.dirLight.color.setHex(0xfb923c);
      this.dirLight.intensity = 1.45;
      this.rimLight.color.setHex(0xf472b6);
      this.rimLight.intensity = 1.8;
      this.railLedMat.emissiveIntensity = 1.5;
      this.neonAccentLights.forEach((l) => (l.intensity = 1.25));
    } else {
      this.scene.background = new THREE.Color(0x090a26);
      this.ambientLight.color.setHex(0x6366f1);
      this.ambientLight.groundColor.setHex(0x0f172a);
      this.ambientLight.intensity = 0.65;
      this.dirLight.color.setHex(0x93c5fd);
      this.dirLight.intensity = 0.85;
      this.rimLight.color.setHex(0x22d3ee);
      this.rimLight.intensity = 2.6;
      this.railLedMat.emissiveIntensity = 2.5;
      this.neonAccentLights.forEach((l) => (l.intensity = 2.2));
    }
  }

  public resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;

    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);

    if (aspect < 0.72) {
      const scale = 0.72 / Math.max(0.42, aspect);
      this.baseCamPos.set(0, 44.5 * scale * 0.96, 31.5 * scale * 0.96);
      this.baseCamLook.set(0, 0.2, -0.8);
      this.camera.fov = 46;
    } else if (aspect < 1.15) {
      this.baseCamPos.set(0, 44.0, 31.0);
      this.baseCamLook.set(0, 0.2, -0.6);
      this.camera.fov = 44;
    } else {
      this.baseCamPos.set(0, 44.5, 31.5);
      this.baseCamLook.set(0, 0.4, -0.8);
      this.camera.fov = 44;
    }
    this.camera.updateProjectionMatrix();
  }

  public syncAndRender(physics: PinballPhysics, mission: MissionState, dt: number): void {
    this.clockTime += dt;

    // 1. Flippers & Plunger
    this.leftFlipperGroup.rotation.y = -physics.leftFlipper.angle;
    this.rightFlipperGroup.rotation.y = -physics.rightFlipper.angle;
    this.plungerGroup.position.z = SHOOTER_REST_Z + 0.6 + physics.plungerPull * 1.45;
    this.plungerSpring.scale.y = Math.max(0.35, 1 - physics.plungerPull * 0.55);

    // 2. Signature Pup-Specific Animated Cabinet Effects (immediately obvious!)
    if (this.activePup === 'chase' && (this.powerActiveVisual || Math.sin(this.clockTime * 3) > 0.5)) {
      // Police red/blue flashing siren LED rails!
      const isRed = Math.sin(this.clockTime * (this.powerActiveVisual ? 16 : 6)) > 0;
      const sirenColor = isRed ? 0xff2a3c : 0x1d6bff;
      this.railLedMat.color.setHex(sirenColor);
      this.railLedMat.emissive.setHex(sirenColor);
    } else {
      this.railLedMat.color.copy(this.activePupColor);
      this.railLedMat.emissive.copy(this.activePupColor);
    }
    this.chaseBeamMesh.visible = physics.sirenMagnetActive;
    if (physics.sirenMagnetActive) {
      this.chaseBeamMesh.rotation.y = Math.sin(this.clockTime * 8) * 0.1;
    }

    // 3. Pop Bumpers
    physics.bumpers.forEach((b, i) => {
      const entry = this.bumperGroups[i];
      if (!entry) return;
      const pop = 1 + b.hitFlash * 0.26;
      entry.group.scale.set(pop, 1 - b.hitFlash * 0.14, pop);
      const wavePulse = physics.waveBoostActive ? 0.5 + 0.5 * Math.sin(this.clockTime * 14 + i) : 0;
      entry.ringMat.emissiveIntensity = 0.65 + b.hitFlash * 2.4 + wavePulse * 1.5;
      entry.light.intensity = 0.55 + b.hitFlash * 3.6 + wavePulse * 1.8;
    });

    // 4. 13 Round Rubber Posts
    physics.rubberPosts.forEach((p, i) => {
      const entry = this.postMeshes[i];
      if (!entry) return;
      const s = 1 + p.hitFlash * 0.3;
      entry.group.scale.set(s, 1, s);
      entry.ringMat.emissiveIntensity = (p.isKicker ? 1.0 : 0.45) + p.hitFlash * 2.2;
    });

    // 5. Adventure Bay Whirlpool Turntable (spins faster & brighter for Zuma!)
    this.whirlpoolDisc.rotation.y = -physics.whirlpoolAngle;
    const zumaGlow = this.activePup === 'zuma' || physics.waveBoostActive ? 0.9 : 0;
    this.whirlpoolRimMat.emissiveIntensity =
      0.75 + zumaGlow + physics.whirlpoolFlash * 1.8 + 0.25 * Math.sin(this.clockTime * 8);
    if (physics.waveBoostActive) {
      this.whirlpoolRimMat.emissive.setHSL((this.clockTime * 0.7) % 1, 0.95, 0.55);
    } else if (this.activePup === 'zuma') {
      this.whirlpoolRimMat.emissive.setHex(0x22d3ee);
    } else {
      this.whirlpoolRimMat.emissive.setHex(0x06b6d4);
    }

    // 6. Ryder's Rescue Scoop Saucer
    const scoopPulse = physics.scoopOccupied ? 2.8 : 0.9 + 0.4 * Math.sin(this.clockTime * 5);
    this.scoopRimMat.emissiveIntensity = scoopPulse + physics.scoopFlash * 2.0;
    this.scoopLight.intensity = physics.scoopOccupied ? 3.5 : 0.8 + physics.scoopFlash * 2.4;

    // 7. Center Paw Saver Post (extra-large glowing golden shield for Rubble!)
    const targetSaverY = physics.centerSaverActive ? 0 : -1.4;
    this.centerSaverGroup.position.y += (targetSaverY - this.centerSaverGroup.position.y) * Math.min(1, dt * 12);
    const saverScale = (physics.centerSaverRadius / 0.78) * (1 + physics.centerSaverFlash * 0.28);
    this.centerSaverGroup.scale.set(saverScale, 1 + physics.centerSaverFlash * 0.2, saverScale);
    this.centerSaverMat.emissiveIntensity =
      (this.activePup === 'rubble' ? 1.35 : 0.65) + physics.centerSaverFlash * 2.2;

    // 8. Outlane Kickbacks & Slingshots (glowing super-green for Rocky!)
    this.leftKickbackMesh.visible = physics.outlaneKickbackActive;
    this.rightKickbackMesh.visible = physics.outlaneKickbackActive;
    const rockyPulse = this.activePup === 'rocky' || physics.superRecycleActive ? 0.6 : 0;
    this.leftKickbackMesh.scale.y = 1 + rockyPulse * 0.35 + physics.leftKickbackFlash * 1.4;
    this.rightKickbackMesh.scale.y = 1 + rockyPulse * 0.35 + physics.rightKickbackFlash * 1.4;
    this.slingMatL.emissiveIntensity = 0.35 + physics.slingshotFlashL * 2.4;
    this.slingMatR.emissiveIntensity = 0.35 + physics.slingshotFlashR * 2.4;

    // 9. Drop Targets & Standup Paw Targets
    physics.dropTargets.forEach((dtgt, i) => {
      const mesh = this.dropTargetMeshes[i];
      if (!mesh) return;
      const targetY = dtgt.down ? -0.75 : 0.68;
      mesh.position.y += (targetY - mesh.position.y) * Math.min(1, dt * 16);
    });

    physics.standupTargets.forEach((st, i) => {
      const entry = this.standupMeshes[i];
      if (!entry) return;
      const sc = 1 + st.hitFlash * 0.28;
      entry.mesh.scale.set(sc, 1, sc);
      entry.mat.color.setHex(st.lit ? 0xfacc15 : 0x38bdf8);
      entry.mat.emissive.setHex(st.lit ? 0xf59e0b : 0x0284c7);
      entry.mat.emissiveIntensity = (st.lit ? 1.8 : 0.55) + st.hitFlash * 2.0;
    });

    // 10. Rollovers + Golden Skill Shot Halo
    let skillLane: { x: number; z: number } | null = null;
    physics.rollovers.forEach((r, i) => {
      const mat = this.rolloverMats[i];
      if (!mat) return;
      if (r.skillShot) skillLane = r;
      mat.emissiveIntensity = r.lit ? 2.2 : r.skillShot ? 1.6 : 0.25;
      mat.color.setHex(r.lit ? 0x4ade80 : r.skillShot ? 0xfef08a : 0x38bdf8);
      mat.emissive.setHex(r.lit ? 0x22c55e : r.skillShot ? 0xfacc15 : 0x0284c7);
    });
    if (skillLane) {
      this.skillShotRing.visible = true;
      this.skillShotRing.position.set(
        (skillLane as { x: number; z: number }).x,
        0.38 + Math.sin(this.clockTime * 8) * 0.14,
        (skillLane as { x: number; z: number }).z
      );
      this.skillShotRing.scale.setScalar(0.95 + Math.sin(this.clockTime * 8) * 0.12);
    } else {
      this.skillShotRing.visible = false;
    }

    // 11. Spinner & Lookout Beacon
    this.spinnerRotor.rotation.y = physics.spinnerAngle;
    this.lookoutBeacon.rotation.y += dt * 1.9;

    // 12. 3D Pup Figures (active pup stands taller & bouncier!)
    let pIdx = 0;
    for (const [pupId, entry] of this.pupFigures) {
      pIdx++;
      const isActive = pupId === this.activePup;
      const targetScale = isActive ? 1.24 : 0.96;
      entry.group.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), Math.min(1, dt * 8));
      if (entry.cheerTimer > 0) {
        entry.cheerTimer = Math.max(0, entry.cheerTimer - dt);
        const hop = Math.abs(Math.sin(entry.cheerTimer * Math.PI * 3.5)) * 1.95;
        entry.group.position.y = entry.baseY + hop;
        entry.group.rotation.y += dt * 10;
      } else {
        entry.group.position.y =
          entry.baseY + Math.sin(this.clockTime * (isActive ? 5.0 : 3.0) + pIdx) * (isActive ? 0.26 : 0.12);
      }
    }

    // 13. Skye's 3D Helicopter (swoops during Ball Save/Power, AND hovers visibly over Lookout when Skye is selected!)
    if (this.copterAnimTimer > 0) {
      this.copterAnimTimer = Math.max(0, this.copterAnimTimer - dt);
      const u = 1 - this.copterAnimTimer / 1.6;
      this.skyeCopter.visible = true;
      this.skyeCopter.position.set(
        -16 + u * 32,
        7.5 + Math.sin(u * Math.PI) * 1.8,
        -10 + Math.sin(u * Math.PI * 2) * 3.5
      );
      this.skyeCopter.rotation.y = Math.PI * 0.5;
      this.skyeCopter.rotation.z = -0.18;
      this.skyeRotor.rotation.y += dt * 36;
    } else if (this.activePup === 'skye') {
      // Hover visibly over the upper right sky when Skye is the lead pup!
      this.skyeCopter.visible = true;
      this.skyeCopter.position.set(
        7.8 + Math.sin(this.clockTime * 1.5) * 1.4,
        8.6 + Math.sin(this.clockTime * 3.2) * 0.45,
        -14.2 + Math.cos(this.clockTime * 1.3) * 1.2
      );
      this.skyeCopter.rotation.y = -0.55 + Math.sin(this.clockTime * 1.2) * 0.25;
      this.skyeCopter.rotation.z = 0;
      this.skyeRotor.rotation.y += dt * 28;
    } else {
      this.skyeCopter.visible = false;
    }

    // 14. Mission Arrows
    const zones: MissionState['targetZone'][] = ['ramp', 'targets', 'bumpers', 'spinner'];
    for (const z of zones) {
      const grp = this.missionArrows[z];
      const active = mission.targetZone === z;
      grp.visible = active;
      if (active) {
        grp.children.forEach((child, idx) => {
          const pulse = 0.5 + 0.5 * Math.sin(this.clockTime * 7.5 - idx * 1.1);
          child.scale.setScalar(0.85 + pulse * 0.35);
          const m = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
          m.opacity = 0.35 + pulse * 0.65;
        });
      }
    }

    // 15. Pinballs & Glowing Trails
    const activeIds = new Set<number>();
    for (const ball of physics.balls) {
      activeIds.add(ball.id);
      let mesh = this.ballMeshes.get(ball.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.ballGeo, this.ballMaterial);
        mesh.castShadow = true;
        this.scene.add(mesh);
        this.ballMeshes.set(ball.id, mesh);

        const trails: THREE.Mesh[] = [];
        for (let k = 0; k < 6; k++) {
          const tMat = new THREE.MeshBasicMaterial({
            color: this.activePupColor,
            transparent: true,
            opacity: 0.55 * (1 - k / 6),
          });
          const tm = new THREE.Mesh(this.trailGeo, tMat);
          this.scene.add(tm);
          trails.push(tm);
        }
        this.ballTrailMeshes.set(ball.id, trails);
      }

      mesh.position.set(ball.x, ball.y, ball.z);
      mesh.rotation.x += ball.vz * dt * 1.4;
      mesh.rotation.z -= ball.vx * dt * 1.4;
      mesh.rotation.y += ball.spin * dt * 0.5;

      const trails = this.ballTrailMeshes.get(ball.id)!;
      const spd = Math.hypot(ball.vx, ball.vz);
      const showTrail = spd > 11 || ball.onRamp || physics.balls.length > 1 || this.powerActiveVisual;
      for (let k = 0; k < trails.length; k++) {
        const pt = ball.trail[k * 2];
        const tm = trails[k];
        if (pt && showTrail) {
          tm.visible = true;
          tm.position.set(pt.x, pt.y, pt.z);
          tm.scale.setScalar(1 - k / trails.length);
          const mat = tm.material as THREE.MeshBasicMaterial;
          mat.color.copy(this.activePupColor);
        } else {
          tm.visible = false;
        }
      }
    }

    for (const [id, mesh] of this.ballMeshes) {
      if (!activeIds.has(id)) {
        this.scene.remove(mesh);
        this.ballMeshes.delete(id);
        const trails = this.ballTrailMeshes.get(id);
        if (trails) {
          trails.forEach((tm) => {
            this.scene.remove(tm);
            (tm.material as THREE.Material).dispose();
          });
          this.ballTrailMeshes.delete(id);
        }
      }
    }

    // 16. Particles & Shockwaves
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 22 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.2, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.rotSpeed * dt;
      p.mesh.rotation.y += p.rotSpeed * dt;
      p.mesh.scale.setScalar(Math.max(0.01, 1 - p.life / p.maxLife));
    }

    for (let i = this.shockRings.length - 1; i >= 0; i--) {
      const r = this.shockRings[i];
      r.life += dt;
      if (r.life >= r.maxLife) {
        this.scene.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.shockRings.splice(i, 1);
        continue;
      }
      const u = r.life / r.maxLife;
      r.mesh.scale.setScalar(1 + u * r.maxScale);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.85;
    }

    // 17. Camera positioning + gentle tactile shake & nudge jolt
    this.nudgeOffsetX *= Math.pow(0.01, dt);
    let sx = this.nudgeOffsetX;
    let sy = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const amp = this.shakeIntensity * (this.shakeTimer / 0.22);
      sx += (Math.random() - 0.5) * amp;
      sy += (Math.random() - 0.5) * amp;
    }
    this.camera.position.set(this.baseCamPos.x + sx, this.baseCamPos.y + sy, this.baseCamPos.z);
    this.camera.lookAt(this.baseCamLook);

    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
