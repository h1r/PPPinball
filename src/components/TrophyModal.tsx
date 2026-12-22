import React from 'react';
import { BADGES, BALL_SKINS, isSkinUnlocked } from '../game/catalog';
import type { BallSkinId, SavedProgress } from '../game/types';
import { BadgeStickerIcon } from './PupIllustrations';
import { Lock, Sparkles, Trophy, X } from 'lucide-react';

interface TrophyModalProps {
  progress: SavedProgress;
  selectedSkin: BallSkinId;
  onSelectSkin: (skin: BallSkinId) => void;
  onClose: () => void;
}

export const TrophyModal: React.FC<TrophyModalProps> = ({
  progress,
  selectedSkin,
  onSelectSkin,
  onClose,
}) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="trophy-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-pill">
            <Trophy size={26} color="#facc15" />
            <span>
              {progress.unlockedBadges.length} / {BADGES.length}
            </span>
          </div>
          <button className="icon-circle-btn close-btn" onClick={onClose} aria-label="Close">
            <X size={26} />
          </button>
        </div>

        {/* Unlockable 3D Ball Skins */}
        <div className="skin-picker-section">
          <div className="section-icon-row">
            <Sparkles size={20} color="#fde047" />
          </div>
          <div className="skin-grid">
            {BALL_SKINS.map((skin) => {
              const unlocked = isSkinUnlocked(skin.id, progress.unlockedBadges);
              const active = selectedSkin === skin.id;
              return (
                <button
                  key={skin.id}
                  className={`skin-orb-btn ${active ? 'active' : ''} ${unlocked ? '' : 'locked'}`}
                  disabled={!unlocked}
                  onClick={() => unlocked && onSelectSkin(skin.id)}
                  aria-label={skin.id}
                >
                  <span
                    className="skin-orb"
                    style={{
                      background:
                        skin.id === 'rainbow'
                          ? 'conic-gradient(#ff384c, #ffb800, #22c55e, #38bdf8, #8b5cf6, #ff5eb8, #ff384c)'
                          : `radial-gradient(circle at 30% 25%, #ffffff, ${skin.color} 55%, ${skin.accent})`,
                    }}
                  >
                    {!unlocked && <Lock size={20} color="#fff" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 12 Collectible Sticker Badges */}
        <div className="sticker-grid">
          {BADGES.map((b) => {
            const unlocked = progress.unlockedBadges.includes(b.id);
            return <BadgeStickerIcon key={b.id} icon={b.icon} color={b.color} unlocked={unlocked} />;
          })}
        </div>
      </div>
    </div>
  );
};
