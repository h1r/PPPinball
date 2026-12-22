type SfxName =
  | 'flipper-up'
  | 'flipper-down'
  | 'bumper-1'
  | 'bumper-2'
  | 'bumper-3'
  | 'bumper-4'
  | 'bumper-5'
  | 'slingshot'
  | 'plunger-launch'
  | 'drop-target'
  | 'ramp-whoosh'
  | 'spinner-tick'
  | 'pup-bark'
  | 'rescue-fanfare'
  | 'multiball-horn'
  | 'ball-save'
  | 'drain-gentle'
  | 'badge-unlock'
  | 'power-activate'
  | 'wall-tap';

const ALL_FILES: Array<SfxName | 'music-base' | 'music-hero'> = [
  'music-base',
  'music-hero',
  'flipper-up',
  'flipper-down',
  'bumper-1',
  'bumper-2',
  'bumper-3',
  'bumper-4',
  'bumper-5',
  'slingshot',
  'plunger-launch',
  'drop-target',
  'ramp-whoosh',
  'spinner-tick',
  'pup-bark',
  'rescue-fanfare',
  'multiball-horn',
  'ball-save',
  'drain-gentle',
  'badge-unlock',
  'power-activate',
  'wall-tap',
];

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private baseMusicGain: GainNode | null = null;
  private heroMusicGain: GainNode | null = null;
  private baseMusicSource: AudioBufferSourceNode | null = null;
  private heroMusicSource: AudioBufferSourceNode | null = null;

  private rollGain: GainNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;

  private buffers = new Map<string, AudioBuffer>();
  private loadingPromise: Promise<void> | null = null;
  private musicStarted = false;
  private musicMuted = false;
  private sfxMuted = false;
  private heroIntensity = 0;
  private bumperStep = 0;
  private lastWallTime = 0;
  private lastSpinnerTime = 0;

  public async unlock(): Promise<void> {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.16;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.92;

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicMuted ? 0 : 0.42;

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxMuted ? 0 : 0.9;

      this.baseMusicGain = this.ctx.createGain();
      this.baseMusicGain.gain.value = 1;

      this.heroMusicGain = this.ctx.createGain();
      this.heroMusicGain.gain.value = 0;

      this.baseMusicGain.connect(this.musicBus);
      this.heroMusicGain.connect(this.musicBus);
      this.musicBus.connect(compressor);
      this.sfxBus.connect(compressor);
      compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.setupRollingNoise();
    }

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Ignore resume failure if outside gesture
      }
    }

    if (!this.loadingPromise) {
      this.loadingPromise = this.preloadAll();
    }
    await this.loadingPromise;
    this.startMusicLoop();
  }

  private setupRollingNoise(): void {
    if (!this.ctx || !this.sfxBus) return;
    // Soft pink-noise metallic rolling sound (only audible when ball rolls fast)
    const length = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2) * 0.45;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    src.start();

    this.rollFilter = filter;
    this.rollGain = gain;
  }

  private async preloadAll(): Promise<void> {
    if (!this.ctx) return;
    const queue = [...ALL_FILES];
    const worker = async () => {
      while (queue.length > 0 && this.ctx) {
        const name = queue.shift();
        if (!name) break;
        try {
          const res = await fetch(`./audio/${name}.mp3`);
          if (!res.ok) continue;
          const arr = await res.arrayBuffer();
          if (!this.ctx) return;
          const decoded = await this.ctx.decodeAudioData(arr);
          this.buffers.set(name, decoded);
          if (this.buffers.has('music-base') && this.buffers.has('music-hero')) {
            this.startMusicLoop();
          }
        } catch {
          // Gracefully skip if individual asset fails
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }

  private startMusicLoop(): void {
    if (this.musicStarted || !this.ctx || !this.baseMusicGain || !this.heroMusicGain) return;
    const baseBuf = this.buffers.get('music-base');
    const heroBuf = this.buffers.get('music-hero');
    if (!baseBuf) return;

    this.musicStarted = true;
    const now = this.ctx.currentTime + 0.05;

    // 8 bars @ 124 BPM = 15.48387096s exact seamless musical loop
    const loopLen = (32 * 60) / 124;
    const usableEnd = Math.min(baseBuf.duration, loopLen);

    const baseSrc = this.ctx.createBufferSource();
    baseSrc.buffer = baseBuf;
    baseSrc.loop = true;
    baseSrc.loopStart = 0;
    baseSrc.loopEnd = usableEnd;
    baseSrc.connect(this.baseMusicGain);
    baseSrc.start(now);
    this.baseMusicSource = baseSrc;

    if (heroBuf) {
      const heroSrc = this.ctx.createBufferSource();
      heroSrc.buffer = heroBuf;
      heroSrc.loop = true;
      heroSrc.loopStart = 0;
      heroSrc.loopEnd = Math.min(heroBuf.duration, loopLen);
      heroSrc.connect(this.heroMusicGain);
      heroSrc.start(now);
      this.heroMusicSource = heroSrc;
    }
  }

  public setHeroIntensity(level: number): void {
    this.heroIntensity = Math.max(0, Math.min(1, level));
    if (!this.ctx || !this.heroMusicGain) return;
    const now = this.ctx.currentTime;
    this.heroMusicGain.gain.cancelScheduledValues(now);
    this.heroMusicGain.gain.setTargetAtTime(this.heroIntensity * 0.85, now, 0.45);
  }

  public setRollSpeed(speed: number): void {
    if (!this.ctx || !this.rollGain || !this.rollFilter) return;
    const norm = Math.max(0, Math.min(1, (speed - 2.5) / 28));
    const targetGain = this.sfxMuted ? 0 : norm * norm * 0.085;
    const targetFreq = 260 + norm * 620;
    const now = this.ctx.currentTime;
    this.rollGain.gain.setTargetAtTime(targetGain, now, 0.05);
    this.rollFilter.frequency.setTargetAtTime(targetFreq, now, 0.05);
  }

  public setMusicMuted(muted: boolean): void {
    this.musicMuted = muted;
    if (!this.ctx || !this.musicBus) return;
    this.musicBus.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.08);
  }

  public setSfxMuted(muted: boolean): void {
    this.sfxMuted = muted;
    if (!this.ctx || !this.sfxBus) return;
    this.sfxBus.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.04);
    if (muted && this.rollGain) {
      this.rollGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public isSfxMuted(): boolean {
    return this.sfxMuted;
  }

  public play(name: SfxName, opts?: { pan?: number; gain?: number; rate?: number; jitter?: number }): void {
    if (this.sfxMuted || !this.ctx || !this.sfxBus) return;
    const buf = this.buffers.get(name);
    if (!buf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const jitter = opts?.jitter ?? 0.03;
    const rate = (opts?.rate ?? 1) * (1 + (Math.random() * 2 - 1) * jitter);
    src.playbackRate.value = Math.max(0.5, Math.min(2.0, rate));

    const g = this.ctx.createGain();
    g.gain.value = opts?.gain ?? 1;

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, opts?.pan ?? 0));
      src.connect(g);
      g.connect(panner);
      panner.connect(this.sfxBus);
    } else {
      src.connect(g);
      g.connect(this.sfxBus);
    }

    src.start();
  }

  public playBumper(panX: number, intensity = 1): void {
    this.bumperStep = (this.bumperStep + 1) % 5;
    const name = `bumper-${this.bumperStep + 1}` as SfxName;
    this.play(name, { pan: panX, gain: 0.72 + Math.min(0.35, intensity * 0.25), jitter: 0.015 });
  }

  public playWallTap(panX: number, speed: number): void {
    const now = performance.now();
    if (now - this.lastWallTime < 55 || speed < 5) return;
    this.lastWallTime = now;
    const vol = Math.min(0.45, ((speed - 5) / 30) * 0.42);
    this.play('wall-tap', { pan: panX, gain: vol, jitter: 0.08 });
  }

  public playSpinnerTick(panX: number, spinSpeed: number): void {
    const now = performance.now();
    if (now - this.lastSpinnerTime < 45) return;
    this.lastSpinnerTime = now;
    const rate = 0.9 + Math.min(0.5, spinSpeed * 0.025);
    this.play('spinner-tick', { pan: panX, gain: 0.55, rate, jitter: 0.02 });
  }

  public dispose(): void {
    try {
      this.baseMusicSource?.stop();
      this.heroMusicSource?.stop();
      this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
  }
}
