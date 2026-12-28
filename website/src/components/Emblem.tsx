export function Emblem({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <linearGradient id="emGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff1c4" />
          <stop offset="0.45" stopColor="#e2b85f" />
          <stop offset="1" stopColor="#7d571c" />
        </linearGradient>
        <radialGradient id="emCore" cx="0.5" cy="0.4" r="0.7">
          <stop offset="0" stopColor="#ff8a4a" />
          <stop offset="0.5" stopColor="#9e1f2f" />
          <stop offset="1" stopColor="#2a0a10" />
        </radialGradient>
      </defs>
      <path d="M60 4 L108 24 V60 C108 88 88 108 60 116 C32 108 12 88 12 60 V24 Z" fill="#0d0a0d" stroke="url(#emGold)" strokeWidth="3" />
      <path d="M60 12 L100 29 V60 C100 83 83 100 60 107 C37 100 20 83 20 60 V29 Z" fill="url(#emCore)" opacity="0.9" />
      <path d="M60 12 L100 29 V60 C100 83 83 100 60 107 C37 100 20 83 20 60 V29 Z" fill="none" stroke="url(#emGold)" strokeWidth="1" opacity="0.6" />
      {/* anvil */}
      <path d="M34 62 H86 L80 70 H66 V80 H80 L86 88 H34 L40 80 H54 V70 H40 Z" fill="url(#emGold)" />
      <path d="M30 60 H90 L86 64 H34 Z" fill="#fff1c4" opacity="0.8" />
      {/* hammer */}
      <path d="M58 24 H78 L82 30 V40 L78 44 H58 L54 40 V30 Z" fill="url(#emGold)" />
      <rect x="64" y="44" width="6" height="18" fill="url(#emGold)" transform="rotate(0 67 53)" />
      {/* sparks */}
      <circle cx="46" cy="50" r="2" fill="#ffd28a" />
      <circle cx="88" cy="50" r="1.6" fill="#ffb36b" />
      <circle cx="50" cy="40" r="1.2" fill="#ffe3b0" />
    </svg>
  );
}
