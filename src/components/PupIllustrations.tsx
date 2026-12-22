import React from 'react';
import type { MissionType, PupId } from '../game/types';

export const PupAvatar: React.FC<{ pupId: PupId; size?: number }> = ({ pupId, size = 56 }) => {
  const styles: Record<
    PupId,
    { bg: string; hat: string; trim: string; fur: string; ear: string; spots?: boolean; goggles?: boolean }
  > = {
    chase: { bg: '#1d6bff', hat: '#1e40af', trim: '#ffd43b', fur: '#b07240', ear: '#6b3f1d' },
    marshall: { bg: '#ff384c', hat: '#dc2626', trim: '#facc15', fur: '#ffffff', ear: '#e2e8f0', spots: true },
    skye: { bg: '#ff5eb8', hat: '#ec4899', trim: '#fef08a', fur: '#f2cfa3', ear: '#d9a46c', goggles: true },
    rubble: { bg: '#ffb800', hat: '#facc15', trim: '#1e293b', fur: '#e2a765', ear: '#a16207' },
    rocky: { bg: '#22c55e', hat: '#16a34a', trim: '#fb923c', fur: '#94a3b8', ear: '#475569' },
    zuma: { bg: '#ff7a18', hat: '#ea580c', trim: '#38bdf8', fur: '#8b5a2b', ear: '#5c3718' },
  };
  const s = styles[pupId];

  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      {/* Shield Background */}
      <path
        d="M50 5 L90 20 V52 C90 74 72 89 50 96 C28 89 10 74 10 52 V20 Z"
        fill={s.bg}
        stroke="#ffffff"
        strokeWidth="5"
      />
      {/* Cute Ears */}
      {pupId === 'chase' || pupId === 'rocky' ? (
        <>
          <polygon points="20,44 28,20 42,38" fill={s.ear} />
          <polygon points="80,44 72,20 58,38" fill={s.ear} />
        </>
      ) : (
        <>
          <ellipse cx="22" cy="54" rx="10" ry="18" transform="rotate(14 22 54)" fill={s.ear} />
          <ellipse cx="78" cy="54" rx="10" ry="18" transform="rotate(-14 78 54)" fill={s.ear} />
        </>
      )}
      {/* Face */}
      <circle cx="50" cy="57" r="24" fill={s.fur} />
      {s.spots && (
        <>
          <circle cx="36" cy="52" r="4" fill="#1e293b" />
          <circle cx="65" cy="60" r="3.5" fill="#1e293b" />
          <circle cx="40" cy="68" r="3" fill="#1e293b" />
        </>
      )}
      {/* Snout */}
      <ellipse cx="50" cy="65" rx="11" ry="8" fill="#fff7ed" />
      <ellipse cx="50" cy="62" rx="5.5" ry="4" fill="#1e293b" />
      {/* Happy Smile */}
      <path d="M43 69 Q50 75 57 69" fill="none" stroke="#1e293b" strokeWidth="2.8" strokeLinecap="round" />
      {/* Big Sparkly Eyes */}
      <circle cx="40" cy="53" r="4.8" fill="#111827" />
      <circle cx="60" cy="53" r="4.8" fill="#111827" />
      <circle cx="41.5" cy="51.3" r="1.8" fill="#ffffff" />
      <circle cx="61.5" cy="51.3" r="1.8" fill="#ffffff" />
      {/* Hat / Helmet */}
      <path d="M26 42 Q50 18 74 42 Z" fill={s.hat} />
      <rect x="23" y="38" width="54" height="7" rx="3.5" fill={s.trim} />
      {s.goggles ? (
        <>
          <circle cx="41" cy="36" r="6" fill="#fef08a" stroke="#fff" strokeWidth="2" />
          <circle cx="59" cy="36" r="6" fill="#fef08a" stroke="#fff" strokeWidth="2" />
        </>
      ) : (
        <circle cx="50" cy="33" r="5" fill={s.trim} />
      )}
    </svg>
  );
};

export const MissionIllustration: React.FC<{ type: MissionType; size?: number }> = ({
  type,
  size = 44,
}) => {
  if (type === 'chickaletta') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="30" fill="#fef3c7" stroke="#f59e0b" strokeWidth="3" />
        {/* Cute Chickaletta chicken */}
        <ellipse cx="32" cy="40" rx="15" ry="12" fill="#ffffff" />
        <circle cx="32" cy="24" r="10" fill="#ffffff" />
        <path d="M28 14 Q32 8 36 14 Q39 10 38 17 H26 Z" fill="#ef4444" />
        <polygon points="39,23 49,26 39,29" fill="#f97316" />
        <circle cx="35" cy="22" r="2.2" fill="#111827" />
      </svg>
    );
  }
  if (type === 'kitties') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="30" fill="#f3e8ff" stroke="#a855f7" strokeWidth="3" />
        {/* Mischievous Humdinger Kitty */}
        <polygon points="18,30 22,12 32,24" fill="#6b21a8" />
        <polygon points="46,30 42,12 32,24" fill="#6b21a8" />
        <circle cx="32" cy="36" r="16" fill="#7e22ce" />
        <circle cx="26" cy="34" r="3.2" fill="#fde047" />
        <circle cx="38" cy="34" r="3.2" fill="#fde047" />
        <circle cx="26" cy="34" r="1.4" fill="#111827" />
        <circle cx="38" cy="34" r="1.4" fill="#111827" />
        <polygon points="29,40 35,40 32,43" fill="#f472b6" />
      </svg>
    );
  }
  if (type === 'lighthouse') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="30" fill="#fee2e2" stroke="#ef4444" strokeWidth="3" />
        {/* Friendly Flame + Water Splash */}
        <path d="M32 10 C44 22 48 34 42 46 C38 52 26 52 22 46 C16 34 22 22 32 10 Z" fill="#f97316" />
        <path d="M32 22 C38 30 40 38 36 45 C33 48 31 48 28 45 C24 38 26 30 32 22 Z" fill="#fde047" />
        <circle cx="48" cy="20" r="6" fill="#38bdf8" />
      </svg>
    );
  }
  // airlift
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="30" fill="#fce7f3" stroke="#ec4899" strokeWidth="3" />
      {/* Skye's Helicopter */}
      <rect x="14" y="16" width="36" height="4" rx="2" fill="#facc15" />
      <rect x="30" y="18" width="4" height="8" fill="#64748b" />
      <ellipse cx="34" cy="36" rx="15" ry="11" fill="#ec4899" />
      <ellipse cx="39" cy="34" rx="7" ry="6" fill="#bae6fd" />
      <rect x="11" y="34" width="12" height="4" rx="2" fill="#ec4899" />
      <rect x="22" y="48" width="24" height="3" rx="1.5" fill="#475569" />
    </svg>
  );
};

export const PawIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 28,
  color = '#ffffff',
}) => (
  <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
    <ellipse cx="50" cy="65" rx="22" ry="17" fill={color} />
    <ellipse cx="26" cy="40" rx="9" ry="12" transform="rotate(-18 26 40)" fill={color} />
    <ellipse cx="42" cy="28" rx="8.5" ry="12" transform="rotate(-6 42 28)" fill={color} />
    <ellipse cx="58" cy="28" rx="8.5" ry="12" transform="rotate(6 58 28)" fill={color} />
    <ellipse cx="74" cy="40" rx="9" ry="12" transform="rotate(18 74 40)" fill={color} />
  </svg>
);

export const BadgeStickerIcon: React.FC<{ icon: string; color: string; unlocked: boolean }> = ({
  icon,
  color,
  unlocked,
}) => {
  const fill = unlocked ? color : '#334155';
  const stroke = unlocked ? '#ffffff' : '#64748b';
  const symbols: Record<string, string> = {
    paw: '🐾',
    sparkle: '✨',
    tower: '🗼',
    chick: '🐤',
    balls: '🔮',
    bolt: '⚡',
    cat: '🐱',
    copter: '🚁',
    star3: '🌟',
    crown: '👑',
    moon: '🌙',
    heart: '💖',
  };
  return (
    <div
      className={`sticker-badge ${unlocked ? 'unlocked' : 'locked'}`}
      style={{
        background: unlocked
          ? `radial-gradient(circle at 30% 25%, #ffffff66, ${fill})`
          : 'rgba(15,23,42,0.7)',
        borderColor: stroke,
      }}
    >
      <span className="sticker-emoji" style={{ filter: unlocked ? 'none' : 'grayscale(1) opacity(0.35)' }}>
        {symbols[icon] ?? '⭐'}
      </span>
    </div>
  );
};
