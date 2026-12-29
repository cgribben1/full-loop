import type { ReactNode } from 'react'

// Generic line icons for each kind of part (no vendor logos).
const ICONS: Record<string, ReactNode> = {
  chat: (
    <>
      <path d="M4 5h16v11H9l-5 4Z" />
      <path d="M8 9h8M8 12h5" />
    </>
  ),
  table: (
    <>
      <rect x="3.5" y="4" width="17" height="16" rx="2" />
      <path d="M3.5 9h17M3.5 14.5h17M10 9v11" />
    </>
  ),
  play: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m10 8.5 5.5 3.5-5.5 3.5Z" />
    </>
  ),
  gate: (
    <>
      <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5c4.3-1.3 7.5-4.9 7.5-9.5V6Z" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </>
  ),
  activity: <path d="M3 12h4l3-7 4 14 3-7h4" />,
  scan: (
    <>
      <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" />
      <path d="M8 9h8M8 12h8M8 15h5" />
    </>
  ),
  usercheck: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 20a6 6 0 0 1 12 0" />
      <path d="m16 11 2 2 4-4" />
    </>
  ),
  building: (
    <>
      <rect x="4" y="3" width="11" height="18" rx="1" />
      <path d="M15 9h5v12h-5M8 7h3M8 11h3M8 15h3" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M2.5 12h19" />
      <path d="M12 2.5a14.5 14.5 0 0 1 0 19a14.5 14.5 0 0 1 0-19" />
    </>
  ),
  sparkle: (
    <>
      <path d="M12 3c.6 4.2 2.8 6.4 7 7c-4.2.6-6.4 2.8-7 7c-.6-4.2-2.8-6.4-7-7c4.2-.6 6.4-2.8 7-7Z" />
      <path d="M19 16.5c.2 1.3.9 2 2.2 2.2c-1.3.2-2 .9-2.2 2.2c-.2-1.3-.9-2-2.2-2.2c1.3-.2 2-.9 2.2-2.2Z" />
    </>
  ),
  feather: (
    <>
      <path d="M20 4c-7 0-12 5-12 12v4" />
      <path d="M8 16c5 0 9-3 10-8" />
      <path d="M4 20l4-4" />
    </>
  ),
  embed: (
    <>
      <path d="M3 7h6M3 12h6M3 17h6" />
      <path d="m11 9 3 3-3 3" />
      <circle cx="18" cy="7" r="1.4" />
      <circle cx="20" cy="13" r="1.4" />
      <circle cx="17" cy="17.5" r="1.4" />
    </>
  ),
  scatter: (
    <>
      <path d="M4 4v16h16" />
      <circle cx="9" cy="14" r="1.6" />
      <circle cx="12" cy="9" r="1.6" />
      <circle cx="16" cy="12" r="1.6" />
      <circle cx="17.5" cy="6.5" r="1.6" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  cloud: <path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9Z" />,
  split: (
    <>
      <path d="M3 12h17" />
      <path d="M8 12c3.5 0 4-8 8.5-8H20" />
      <path d="M8 12c3.5 0 4 8 8.5 8H20" />
      <path d="m18 10 2 2-2 2" />
      <path d="m18 2 2 2-2 2" />
      <path d="m18 18 2 2-2 2" />
    </>
  ),
  server: (
    <>
      <rect x="3" y="3" width="18" height="7.5" rx="2" />
      <rect x="3" y="13.5" width="18" height="7.5" rx="2" />
      <path d="M7 6.75h.01M7 17.25h.01" />
    </>
  ),
  zap: <path d="M13 2 4 14h7l-1 8 9-12h-7Z" />,
  database: (
    <>
      <ellipse cx="12" cy="5" rx="8.5" ry="3" />
      <path d="M3.5 5v14a8.5 3 0 0 0 17 0V5" />
      <path d="M3.5 12a8.5 3 0 0 0 17 0" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M3 9h18M3 15h18M9.5 3v18" />
    </>
  ),
  braces: (
    <>
      <path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1" />
      <path d="M16 21h1a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1" />
    </>
  ),
  key: (
    <>
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="m10.7 12.3 9.8-9.8" />
      <path d="m16 7 3 3" />
    </>
  ),
  queue: (
    <>
      <path d="M3 6h18M3 18h18M3 12h13" />
      <path d="m13 9 3 3-3 3" />
    </>
  ),
  cog: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" />
    </>
  ),
  box: (
    <>
      <rect x="2.5" y="3.5" width="19" height="5" rx="1" />
      <path d="M4.5 8.5V19a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8.5" />
      <path d="M10 12.5h4" />
    </>
  ),
}

const TONE_HEX: Record<string, string> = {
  slate: '#475569', cyan: '#0891b2', blue: '#2563eb', violet: '#7c3aed', orange: '#ea580c', green: '#16a34a', pink: '#db2777', amber: '#d97706', indigo: '#4f46e5', teal: '#0d9488', rose: '#e11d48', sky: '#0284c7', fuchsia: '#c026d3',
}

export function PartIcon({ icon, tone, size = 18, color }: { icon: string; tone: string; size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? TONE_HEX[tone] ?? '#52525b'} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICONS[icon] ?? <circle cx="12" cy="12" r="8" />}
    </svg>
  )
}
