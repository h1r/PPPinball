import React, { useEffect, useRef, useState } from 'react';
import {
  Home,
  Moon,
  Music,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Sun,
  Sunrise,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BADGES, PUP_MAP, PUPS } from './game/catalog';
import { GameController } from './game/GameController';
import type { GameHUDState, GameMode, PupId, SavedProgress } from './game/types';
import {
  BadgeStickerIcon,
  MissionIllustration,
  PawIcon,
  PupAvatar,
} from './components/PupIllustrations';
import { TrophyModal } from './components/TrophyModal';

export const App: React.FC = () => {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<GameController | null>(null);

  const [hud, setHud] = useState<GameHUDState | null>(null);
  const [progress, setProgress] = useState<SavedProgress | null>(null);
  const [showTrophies, setShowTrophies] = useState(false);
  const [musicMuted, setMusicMuted] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(false);
  const [leftPressed, setLeftPressed] = useState(false);
  const [rightPressed, setRightPressed] = useState(false);
  const [pickingP2, setPickingP2] = useState(false);

  // Track multi-touch pointers cleanly so parent + kid can hold both sides simultaneously!
  const leftPointers = useRef(new Set<number>());
  const rightPointers = useRef(new Set<number>());

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const ctrl = new GameController(
      host,
      (nextHud) => setHud(nextHud),
      (nextProg) => setProgress(nextProg)
    );
    controllerRef.current = ctrl;

    const onResize = () => ctrl.resize();
    window.addEventListener('resize', onResize);

    // Keyboard Controls (Arrows, A/D, Z/M, Shift, Space to launch/power, Up/W/B to gently nudge!)
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const code = e.code;
      if (code === 'ArrowLeft' || code === 'KeyA' || code === 'KeyZ' || code === 'ShiftLeft') {
        e.preventDefault();
        setLeftPressed(true);
        ctrl.setLeftFlipper(true);
      } else if (
        code === 'ArrowRight' ||
        code === 'KeyD' ||
        code === 'KeyM' ||
        code === 'ShiftRight'
      ) {
        e.preventDefault();
        setRightPressed(true);
        ctrl.setRightFlipper(true);
      } else if (code === 'Space' || code === 'ArrowDown' || code === 'Enter') {
        e.preventDefault();
        const cur = ctrl.getHud();
        if (cur.phase === 'menu' || cur.phase === 'gameover') {
          ctrl.startGame();
        } else if (cur.ballWaitingInPlunger) {
          ctrl.beginPlungerCharge();
        } else if (cur.powerCharge >= 100) {
          ctrl.activatePupPower();
        } else {
          ctrl.nudgeTable(0);
        }
      } else if (code === 'ArrowUp' || code === 'KeyW') {
        e.preventDefault();
        const cur = ctrl.getHud();
        if (cur.powerCharge >= 100) ctrl.activatePupPower();
        else ctrl.nudgeTable(0);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'ArrowLeft' || code === 'KeyA' || code === 'KeyZ' || code === 'ShiftLeft') {
        setLeftPressed(false);
        ctrl.setLeftFlipper(false);
      } else if (
        code === 'ArrowRight' ||
        code === 'KeyD' ||
        code === 'KeyM' ||
        code === 'ShiftRight'
      ) {
        setRightPressed(false);
        ctrl.setRightFlipper(false);
      } else if (code === 'Space' || code === 'ArrowDown' || code === 'Enter') {
        ctrl.releasePlunger(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  const handleHalfDown = (side: 'left' | 'right', e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (side === 'left') {
      leftPointers.current.add(e.pointerId);
      setLeftPressed(true);
      ctrl.setLeftFlipper(true);
    } else {
      rightPointers.current.add(e.pointerId);
      setRightPressed(true);
      ctrl.setRightFlipper(true);
    }
  };

  const handleHalfUp = (side: 'left' | 'right', e: React.PointerEvent<HTMLDivElement>) => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (side === 'left') {
      leftPointers.current.delete(e.pointerId);
      if (leftPointers.current.size === 0) {
        setLeftPressed(false);
        ctrl.setLeftFlipper(false);
      }
    } else {
      rightPointers.current.delete(e.pointerId);
      if (rightPointers.current.size === 0) {
        setRightPressed(false);
        ctrl.setRightFlipper(false);
      }
    }
  };

  const toggleMusic = () => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.unlockAudio();
    const next = !musicMuted;
    setMusicMuted(next);
    ctrl.audio.setMusicMuted(next);
  };

  const toggleSfx = () => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.unlockAudio();
    const next = !sfxMuted;
    setSfxMuted(next);
    ctrl.audio.setSfxMuted(next);
  };

  const handlePupPick = (pupId: PupId) => {
    const ctrl = controllerRef.current;
    if (!ctrl || !hud) return;
    if (hud.mode === 'versus') {
      ctrl.selectPup(pickingP2 ? 1 : 0, pupId);
      setPickingP2(!pickingP2);
    } else {
      ctrl.selectPup(0, pupId);
    }
  };

  const handleModePick = (mode: GameMode) => {
    controllerRef.current?.setMode(mode);
    setPickingP2(false);
  };

  const activePup = hud ? hud.playerPups[hud.activePlayer] : 'chase';
  const powerPct = hud ? Math.min(100, Math.max(0, hud.powerCharge)) : 0;
  const ringCircumference = 2 * Math.PI * 31;
  const ringOffset = ringCircumference * (1 - powerPct / 100);

  return (
    <div className="app-root">
      {/* Live 3D Adventure Bay Pinball Table */}
      <div ref={canvasHostRef} className="canvas-host" />

      {/* Full-Height Left & Right Touch Flipper Zones */}
      {hud?.phase === 'playing' && (
        <div className="touch-zones">
          <div
            className="touch-half"
            onPointerDown={(e) => handleHalfDown('left', e)}
            onPointerUp={(e) => handleHalfUp('left', e)}
            onPointerCancel={(e) => handleHalfUp('left', e)}
          >
            <div className={`flipper-hint left ${leftPressed ? 'pressed' : ''}`}>
              <PawIcon size={34} />
            </div>
          </div>
          <div
            className="touch-half"
            onPointerDown={(e) => handleHalfDown('right', e)}
            onPointerUp={(e) => handleHalfUp('right', e)}
            onPointerCancel={(e) => handleHalfUp('right', e)}
          >
            <div className={`flipper-hint right ${rightPressed ? 'pressed' : ''}`}>
              <PawIcon size={34} />
            </div>
          </div>
        </div>
      )}

      {/* Top HUD Bar */}
      {hud && (
        <div className="hud-top">
          {/* Left: Pup Power Ring + Score */}
          <div className="hud-group hud-left">
            {hud.phase === 'playing' && (
              <>
                <button
                  className={`power-btn ${hud.powerCharge >= 100 ? 'ready' : ''}`}
                  onClick={() => controllerRef.current?.activatePupPower()}
                  aria-label="Pup Power"
                >
                  <svg className="power-ring-svg" viewBox="0 0 70 70">
                    <circle
                      cx="35"
                      cy="35"
                      r="31"
                      fill="none"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth="6"
                    />
                    <circle
                      cx="35"
                      cy="35"
                      r="31"
                      fill="none"
                      stroke={hud.powerCharge >= 100 ? '#fde047' : '#38bdf8'}
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                    />
                  </svg>
                  <PupAvatar pupId={activePup} size={50} />
                  <span className="hud-power-emoji">{PUP_MAP[activePup].powerEmoji}</span>
                </button>

                <div className="hud-pill score-pill">
                  <span>⭐ {hud.scores[hud.activePlayer].toLocaleString()}</span>
                  {hud.multiplier > 1 && <span className="mult-chip">x{hud.multiplier}</span>}
                </div>
              </>
            )}
          </div>

          {/* Center: Visual Rescue Mission Pup-Pad Card */}
          {hud.phase === 'playing' && (
            <div className="hud-group hud-center">
              <div className="mission-card" style={{ borderColor: hud.mission.color }}>
                <MissionIllustration type={hud.mission.type} size={40} />
                <div className="mission-pips">
                  {Array.from({ length: hud.mission.target }).map((_, i) => (
                    <span
                      key={i}
                      className={`mission-pip ${i < hud.mission.progress ? 'filled' : ''}`}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Right: Balls + Lighting + Audio + Menu */}
          <div className="hud-group hud-right">
            {hud.phase === 'playing' && (
              <div className="hud-pill balls-pill">
                {Array.from({ length: Math.min(3, hud.maxBalls) }).map((_, i) => {
                  const visibleRemaining =
                    hud.mode === 'versus' ? Math.ceil(hud.ballsLeft / 2) : hud.ballsLeft;
                  return (
                    <span
                      key={i}
                      className={`ball-dot ${i >= visibleRemaining ? 'spent' : ''}`}
                    />
                  );
                })}
              </div>
            )}

            <button
              className="icon-circle-btn"
              onClick={() => controllerRef.current?.cycleLighting()}
              aria-label="Lighting Theme"
            >
              {hud.lighting === 'day' ? (
                <Sun size={22} color="#fde047" />
              ) : hud.lighting === 'sunset' ? (
                <Sunrise size={22} color="#fb923c" />
              ) : (
                <Moon size={22} color="#a5b4fc" />
              )}
            </button>

            <button
              className={`icon-circle-btn ${musicMuted ? 'muted' : ''}`}
              onClick={toggleMusic}
              aria-label="Toggle Music"
            >
              <Music size={21} />
            </button>

            <button
              className={`icon-circle-btn ${sfxMuted ? 'muted' : ''}`}
              onClick={toggleSfx}
              aria-label="Toggle Sound Effects"
            >
              {sfxMuted ? <VolumeX size={21} /> : <Volume2 size={21} />}
            </button>

            {hud.phase === 'playing' && (
              <button
                className="icon-circle-btn"
                onClick={() => controllerRef.current?.returnToMenu()}
                aria-label="Home"
              >
                <Home size={21} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Giant Glowing Paw Launch Button (Tap for variable launch OR Hold to aim Skill Shot!) */}
      {hud?.phase === 'playing' && hud.ballWaitingInPlunger && (
        <button
          className="launch-paw-btn"
          onPointerDown={(e) => {
            e.stopPropagation();
            controllerRef.current?.beginPlungerCharge();
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            controllerRef.current?.releasePlunger(true);
          }}
          aria-label="Launch Pinball"
        >
          {hud.plungerPull > 0.04 && (
            <svg className="launch-charge-ring" viewBox="0 0 100 100">
              <circle
                cx="50"
                cy="50"
                r="45"
                fill="none"
                stroke="#fef08a"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 45}
                strokeDashoffset={2 * Math.PI * 45 * (1 - hud.plungerPull)}
              />
            </svg>
          )}
          <PawIcon size={48} color="#ffffff" />
        </button>
      )}

      {/* Gentle Table Bump/Nudge Button (or Skye Ball Save indicator right above it) */}
      {hud?.phase === 'playing' && !hud.ballWaitingInPlunger && (
        <button
          className="nudge-btn"
          onPointerDown={(e) => {
            e.stopPropagation();
            controllerRef.current?.nudgeTable(0);
          }}
          aria-label="Nudge Table"
        >
          ⚡
        </button>
      )}

      {/* Skye Ball Save Active Indicator */}
      {hud?.phase === 'playing' && hud.ballSaveTimer > 0 && (
        <div className="ball-save-indicator" style={{ bottom: 'max(78px, calc(env(safe-area-inset-bottom) + 66px))' }}>
          <Shield size={18} />
          <span>🚁</span>
        </div>
      )}

      {/* Non-Blocking Visual Celebration Toast */}
      {hud?.phase === 'playing' && hud.celebration && (
        <div
          key={hud.celebration.key}
          className="celebration-banner"
          style={{ background: hud.celebration.color }}
        >
          {hud.celebration.pupId && <PupAvatar pupId={hud.celebration.pupId} size={52} />}
          {hud.celebration.missionType && (
            <MissionIllustration type={hud.celebration.missionType} size={52} />
          )}
          <span className="celebration-stars">
            {hud.celebration.emoji
              ? hud.celebration.emoji
              : hud.celebration.kind === 'rescue'
              ? '🎉✨🐾'
              : hud.celebration.kind === 'save'
              ? '🚁💖'
              : hud.celebration.kind === 'power'
              ? '⚡🌟'
              : '🏆✨'}
          </span>
        </div>
      )}

      {/* START SCREEN (Zero Reading Required!) */}
      {hud?.phase === 'menu' && progress && (
        <div className="menu-overlay">
          <div className="menu-card">
            <div className="logo-emblem">
              <PawIcon size={36} color="#fde047" />
              <span>PAW PINBALL 3D</span>
            </div>

            {/* 6 Big Visual Pup Selector Tiles with Signature Power Badges! */}
            <div className="pup-grid">
              {PUPS.map((pup) => {
                const isP1 = hud.playerPups[0] === pup.id;
                const isP2 = hud.mode === 'versus' && hud.playerPups[1] === pup.id;
                return (
                  <button
                    key={pup.id}
                    className={`pup-tile ${isP1 ? 'selected' : ''} ${isP2 ? 'selected-p2' : ''}`}
                    onClick={() => handlePupPick(pup.id)}
                    aria-label={pup.name}
                  >
                    {isP1 && <span className="player-tag">{hud.mode === 'versus' ? 'P1' : '★'}</span>}
                    {isP2 && <span className="player-tag p2">P2</span>}
                    <PupAvatar pupId={pup.id} size={64} />
                    <span className="pup-power-chip">{pup.powerEmoji}</span>
                  </button>
                );
              })}
            </div>

            {/* 4 Icon-Driven Play Modes */}
            <div className="mode-row">
              <button
                className={`mode-pill-btn ${hud.mode === 'pup' ? 'active' : ''}`}
                onClick={() => handleModePick('pup')}
                aria-label="Pup Easy Mode"
              >
                <span>🐶🛡️</span>
                <span className="mode-sub">PUP</span>
              </button>
              <button
                className={`mode-pill-btn ${hud.mode === 'coop' ? 'active' : ''}`}
                onClick={() => handleModePick('coop')}
                aria-label="2 Player Co-op Split Flippers"
              >
                <span>🐾🐾</span>
                <span className="mode-sub">CO-OP</span>
              </button>
              <button
                className={`mode-pill-btn ${hud.mode === 'versus' ? 'active' : ''}`}
                onClick={() => handleModePick('versus')}
                aria-label="2 Player Pass and Play"
              >
                <span>🔄👥</span>
                <span className="mode-sub">2P</span>
              </button>
              <button
                className={`mode-pill-btn ${hud.mode === 'arcade' ? 'active' : ''}`}
                onClick={() => handleModePick('arcade')}
                aria-label="Arcade Mode"
              >
                <span>⭐🏆</span>
                <span className="mode-sub">PRO</span>
              </button>
            </div>

            {/* Giant Green PLAY Button + Sticker/Ball-Skin Locker */}
            <div className="menu-actions-row">
              <button
                className="big-play-btn"
                onClick={() => controllerRef.current?.startGame()}
                aria-label="Play"
              >
                <Play size={38} fill="#ffffff" />
                <PawIcon size={34} color="#fef08a" />
              </button>

              <button
                className="trophy-launch-btn"
                onClick={() => {
                  controllerRef.current?.unlockAudio();
                  setShowTrophies(true);
                }}
                aria-label="Stickers and Ball Skins"
              >
                <Trophy size={28} color="#fde047" />
                <span>
                  {progress.unlockedBadges.length}/{BADGES.length}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER CELEBRATION OVERLAY */}
      {hud?.phase === 'gameover' && progress && (
        <div className="menu-overlay">
          <div className="menu-card">
            <div className="stars-row">
              <span>⭐</span>
              <span>🌟</span>
              <span>⭐</span>
            </div>

            {hud.mode === 'versus' ? (
              <div className="versus-scores">
                <div className="versus-box">
                  <PupAvatar pupId={hud.playerPups[0]} size={58} />
                  <span>{hud.scores[0].toLocaleString()}</span>
                </div>
                <div className="versus-box p2">
                  <PupAvatar pupId={hud.playerPups[1]} size={58} />
                  <span>{hud.scores[1].toLocaleString()}</span>
                </div>
              </div>
            ) : (
              <>
                <PupAvatar pupId={hud.playerPups[0]} size={86} />
                <div className="gameover-score">⭐ {hud.scores[0].toLocaleString()}</div>
              </>
            )}

            {/* Newly Unlocked Badges showcase */}
            {hud.newlyUnlockedBadges.length > 0 && (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <Sparkles size={26} color="#fde047" />
                {hud.newlyUnlockedBadges.slice(0, 4).map((bid) => {
                  const def = BADGES.find((b) => b.id === bid);
                  return def ? (
                    <div key={bid} style={{ width: 54 }}>
                      <BadgeStickerIcon icon={def.icon} color={def.color} unlocked={true} />
                    </div>
                  ) : null;
                })}
              </div>
            )}

            <div className="menu-actions-row">
              <button
                className="big-play-btn"
                onClick={() => controllerRef.current?.startGame()}
                aria-label="Play Again"
              >
                <RotateCcw size={34} strokeWidth={3} />
                <PawIcon size={34} color="#fef08a" />
              </button>
              <button
                className="trophy-launch-btn"
                onClick={() => controllerRef.current?.returnToMenu()}
                aria-label="Choose Pup"
              >
                <Home size={28} color="#fde047" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Collectible Sticker Book & Ball Skins Modal */}
      {showTrophies && progress && hud && (
        <TrophyModal
          progress={progress}
          selectedSkin={hud.skin}
          onSelectSkin={(s) => controllerRef.current?.setBallSkin(s)}
          onClose={() => setShowTrophies(false)}
        />
      )}
    </div>
  );
};
