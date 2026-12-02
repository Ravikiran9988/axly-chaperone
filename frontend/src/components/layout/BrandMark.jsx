import { useId } from 'react';

export function BrandMark({ className = 'h-8 w-8 shrink-0' }) {
  const uid = useId().replace(/:/g, '');
  const bgId = `axly-bg-${uid}`;
  const glowId = `axly-glow-${uid}`;
  const rimId = `axly-rim-${uid}`;
  const shieldStrokeId = `axly-shield-stroke-${uid}`;
  const shieldFillId = `axly-shield-fill-${uid}`;
  const orbitId = `axly-orbit-${uid}`;
  const aStrokeId = `axly-a-stroke-${uid}`;
  const lockFillId = `axly-lock-fill-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0f1b38" />
          <stop offset="52%" stopColor="#080f21" />
          <stop offset="100%" stopColor="#050914" />
        </linearGradient>
        <radialGradient id={glowId} cx="32" cy="24" r="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563eb" stopOpacity="0.34" />
          <stop offset="68%" stopColor="#7c3aed" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#070b14" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={rimId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.32" />
          <stop offset="50%" stopColor="#2563eb" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#7c3aed" stopOpacity="0.28" />
        </linearGradient>
        <linearGradient id={shieldStrokeId} x1="14" y1="10" x2="50" y2="55" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="52%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#7c3aed" />
        </linearGradient>
        <linearGradient id={shieldFillId} x1="32" y1="11" x2="32" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#132347" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#081022" stopOpacity="0.98" />
        </linearGradient>
        <linearGradient id={orbitId} x1="10" y1="42" x2="54" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7c3aed" stopOpacity="0.9" />
          <stop offset="55%" stopColor="#38bdf8" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id={aStrokeId} x1="22" y1="17" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="68%" stopColor="#bae6fd" />
          <stop offset="100%" stopColor="#38bdf8" />
        </linearGradient>
        <linearGradient id={lockFillId} x1="27" y1="32" x2="37" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="55%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#7c3aed" />
        </linearGradient>
      </defs>

      <rect x="1" y="1" width="62" height="62" rx="14" fill={`url(#${bgId})`} />
      <rect x="1" y="1" width="62" height="62" rx="14" fill={`url(#${glowId})`} />
      <rect x="2" y="2" width="60" height="60" rx="13" stroke={`url(#${rimId})`} strokeWidth="1.2" />

      <path
        d="M8.5 34.5 C9.5 18.8, 22.8 11, 42.5 13.4 C48.4 14.1, 53 17, 55.6 21.2"
        stroke={`url(#${orbitId})`}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeOpacity="0.78"
      />
      <circle cx="55.6" cy="21.2" r="2.2" fill="#38bdf8" />

      <path
        d="M32 9.5 L50.5 16.6 V31.2 C50.5 43.2 42.6 51.3 32 54.8 C21.4 51.3 13.5 43.2 13.5 31.2 V16.6 Z"
        fill={`url(#${shieldFillId})`}
        stroke={`url(#${shieldStrokeId})`}
        strokeWidth="3.2"
        strokeLinejoin="round"
      />

      <path
        d="M21 43.5 L32 18 L43 43.5"
        stroke={`url(#${aStrokeId})`}
        strokeWidth="3.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <path
        d="M28.6 32.8 V29.6 C28.6 27.7 30.1 26.2 32 26.2 C33.9 26.2 35.4 27.7 35.4 29.6 V32.8"
        stroke="#7dd3fc"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <rect
        x="26"
        y="32.2"
        width="12"
        height="9.4"
        rx="2.3"
        fill={`url(#${lockFillId})`}
        stroke="#e0f2fe"
        strokeWidth="1.2"
      />
      <circle cx="32" cy="36.8" r="1.45" fill="#070b14" />
    </svg>
  );
}
