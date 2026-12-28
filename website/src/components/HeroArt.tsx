export function HeroArt() {
  return (
    <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#120a10" />
          <stop offset="0.45" stopColor="#1d0d14" />
          <stop offset="0.75" stopColor="#140a0d" />
          <stop offset="1" stopColor="#070608" />
        </linearGradient>
        <radialGradient id="moon" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffe9c2" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="#e8b56a" stopOpacity="0.55" />
          <stop offset="1" stopColor="#e8b56a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="forgeGlow" cx="0.5" cy="1" r="0.8">
          <stop offset="0" stopColor="#ff7a3d" stopOpacity="0.55" />
          <stop offset="0.4" stopColor="#9e1f2f" stopOpacity="0.25" />
          <stop offset="1" stopColor="#9e1f2f" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="mt1" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#241419" />
          <stop offset="1" stopColor="#0b080a" />
        </linearGradient>
        <linearGradient id="mt2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#170e12" />
          <stop offset="1" stopColor="#070608" />
        </linearGradient>
        <linearGradient id="castle" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0e0a0d" />
          <stop offset="1" stopColor="#050405" />
        </linearGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#sky)" />
      <circle cx="1120" cy="250" r="260" fill="url(#moon)" />
      <circle cx="1120" cy="250" r="78" fill="#f6d9a6" opacity="0.22" />
      <circle cx="1120" cy="250" r="70" fill="#fbe6bf" opacity="0.18" />
      {/* stars */}
      {Array.from({ length: 70 }).map((_, i) => {
        const x = (i * 227) % 1600;
        const y = (i * 97) % 420;
        const r = (i % 3) * 0.5 + 0.6;
        return <circle key={i} cx={x} cy={y} r={r} fill="#f8e7c4" opacity={0.25 + ((i * 7) % 5) / 10} />;
      })}
      {/* far mountains */}
      <path d="M0 560 L140 420 L230 490 L360 350 L470 470 L600 380 L720 500 L860 330 L980 470 L1100 390 L1240 480 L1380 360 L1500 460 L1600 410 V900 H0 Z" fill="url(#mt1)" opacity="0.85" />
      {/* near mountains */}
      <path d="M0 680 L120 560 L260 640 L400 520 L520 630 L680 540 L820 660 L960 560 L1120 650 L1280 540 L1420 640 L1600 570 V900 H0 Z" fill="url(#mt2)" />
      {/* castle silhouette */}
      <g fill="url(#castle)">
        <path d="M640 760 V560 H660 V530 H680 V560 H700 V500 L720 470 L740 500 V560 H760 V540 H780 V560 H820 V500 L840 462 L860 500 V560 H900 V540 H920 V560 H940 V530 H960 V760 Z" />
        <rect x="600" y="640" width="40" height="120" />
        <path d="M600 640 L620 610 L640 640 Z" />
        <rect x="960" y="640" width="40" height="120" />
        <path d="M960 640 L980 610 L1000 640 Z" />
        <rect x="560" y="700" width="480" height="80" />
      </g>
      {/* castle windows */}
      <g fill="#ffb060" opacity="0.75">
        <rect x="712" y="540" width="6" height="12" />
        <rect x="832" y="530" width="6" height="12" />
        <rect x="770" y="600" width="8" height="16" />
        <rect x="690" y="620" width="6" height="12" />
        <rect x="900" y="620" width="6" height="12" />
      </g>
      <rect x="0" y="700" width="1600" height="200" fill="url(#forgeGlow)" />
      <path d="M0 780 Q400 740 800 780 T1600 770 V900 H0 Z" fill="#060506" />
    </svg>
  );
}

export function Embers({ count = 26 }: { count?: number }) {
  return (
    <div className="embers" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => {
        const left = (i * 37) % 100;
        const delay = (i * 0.73) % 9;
        const duration = 7 + ((i * 1.7) % 7);
        const size = 2 + (i % 3);
        return (
          <span
            key={i}
            className="ember"
            style={{ left: `${left}%`, animationDelay: `${delay}s`, animationDuration: `${duration}s`, width: size, height: size }}
          />
        );
      })}
    </div>
  );
}
