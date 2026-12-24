/* Curved S path shared by the logo mark. The round caps and smooth bowls
   replace the hard black cuts of the source image with curved terminals. */
const S_PATH =
  'M42.5 22.3C42.5 17.6 38.4 15.2 32.6 15.2C26.2 15.2 22.2 18.3 22.2 22.8C22.2 27.8 26.4 29.7 32.4 31.1C38.8 32.6 42.8 34.9 42.8 40.2C42.8 45.4 38.6 48.8 32.2 48.8C26.2 48.8 22 46.2 21.6 41.4';

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo-mark-svg">
      <defs>
        <linearGradient id="sg-tile" x1="8" y1="5" x2="56" y2="59" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#221c32" />
          <stop offset="0.5" stopColor="#130f1d" />
          <stop offset="1" stopColor="#08070d" />
        </linearGradient>
        <linearGradient id="sg-tile-edge" x1="8" y1="5" x2="56" y2="59" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#e2d8fa" stopOpacity="0.4" />
          <stop offset="0.45" stopColor="#e2d8fa" stopOpacity="0.06" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.6" />
        </linearGradient>
        <linearGradient id="sg-s" x1="22" y1="12" x2="44" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#dccdfb" />
          <stop offset="0.42" stopColor="#b9a2ea" />
          <stop offset="1" stopColor="#8763cb" />
        </linearGradient>
        <linearGradient id="sg-s-ridge" x1="20" y1="14" x2="34" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.7" />
          <stop offset="0.55" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sg-band" x1="14" y1="29" x2="50" y2="35" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#e4f3c0" />
          <stop offset="0.5" stopColor="#c6dc99" />
          <stop offset="1" stopColor="#9cb56c" />
        </linearGradient>
        <linearGradient id="sg-band-ridge" x1="32" y1="29.1" x2="32" y2="34.9" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.7" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="sg-tile-glow" cx="0.32" cy="0.24" r="0.75">
          <stop offset="0" stopColor="#c9b8f2" stopOpacity="0.2" />
          <stop offset="0.55" stopColor="#b9a2ea" stopOpacity="0.05" />
          <stop offset="1" stopColor="#b9a2ea" stopOpacity="0" />
        </radialGradient>
        <clipPath id="sg-tile-clip">
          <rect x="5" y="5" width="54" height="54" rx="16" />
        </clipPath>
        <filter id="sg-tile-neu" x="-25%" y="-25%" width="150%" height="150%">
          <feDropShadow dx="1.8" dy="2.2" stdDeviation="1.5" floodColor="#000000" floodOpacity="0.7" />
          <feDropShadow dx="-1.2" dy="-1.4" stdDeviation="1.4" floodColor="#d0bff5" floodOpacity="0.3" />
        </filter>
        <filter id="sg-s-neu" x="-35%" y="-35%" width="170%" height="170%">
          <feDropShadow dx="1.4" dy="2.2" stdDeviation="1.25" floodColor="#000000" floodOpacity="0.62" />
          <feDropShadow dx="-1" dy="-1.2" stdDeviation="1.05" floodColor="#d7c6fb" floodOpacity="0.36" />
        </filter>
        <filter id="sg-band-neu" x="-20%" y="-80%" width="140%" height="260%">
          <feDropShadow dx="0.8" dy="1.8" stdDeviation="1.2" floodColor="#000000" floodOpacity="0.6" />
          <feDropShadow dx="-0.6" dy="-1" stdDeviation="1" floodColor="#d4e6ac" floodOpacity="0.4" />
        </filter>
      </defs>

      {/* Raised dark tile with a soft top-left light edge and bottom-right shadow. */}
      <g filter="url(#sg-tile-neu)">
        <rect x="5" y="5" width="54" height="54" rx="16" fill="url(#sg-tile)" />
      </g>
      <g clipPath="url(#sg-tile-clip)">
        <rect x="5" y="5" width="54" height="54" fill="url(#sg-tile-glow)" />
        <rect x="6.4" y="6.4" width="51.2" height="51.2" rx="14.6" fill="none" stroke="#000000" strokeOpacity="0.38" strokeWidth="1.2" />
      </g>
      <rect x="5.6" y="5.6" width="52.8" height="52.8" rx="15.4" fill="none" stroke="url(#sg-tile-edge)" strokeWidth="1.2" />

      {/* Purple S: soft embossed stroke, curved positive ridge, and seated shadow. */}
      <g filter="url(#sg-s-neu)">
        <path d={S_PATH} fill="none" stroke="url(#sg-s)" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <path
        d={S_PATH}
        fill="none"
        stroke="url(#sg-s-ridge)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="translate(-0.9 -1.3)"
      />

      {/* Raised light green band crossing the waist. */}
      <g filter="url(#sg-band-neu)">
        <rect x="14" y="29.1" width="36" height="5.8" rx="2.9" fill="url(#sg-band)" />
      </g>
      <rect x="15.8" y="30" width="32.4" height="1.5" rx="0.75" fill="url(#sg-band-ridge)" />
      <rect x="15.4" y="33.9" width="33.2" height="0.7" rx="0.35" fill="#000000" fillOpacity="0.22" />
    </svg>
  );
}

export function Brand({
  onClick,
  compact = false,
  className = '',
}: {
  onClick?: () => void;
  compact?: boolean;
  className?: string;
}) {
  const content = (
    <>
      <LogoMark size={compact ? 24 : 32} />
      {!compact && <span className="brand-word">Sagacity</span>}
    </>
  );
  if (onClick) {
    return (
      <button type="button" className={`brand brand-button ${className}`} onClick={onClick} aria-label="Sagacity home">
        {content}
      </button>
    );
  }
  return (
    <a href="/" className={`brand ${className}`} aria-label="Sagacity home">
      {content}
    </a>
  );
}
