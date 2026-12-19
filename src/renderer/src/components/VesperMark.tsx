// The Vesper logo: a V with the evening star at its tip. Same drawing as build/icon.svg.
export function VesperMark({ className }: { className?: string }): React.JSX.Element {
  return (
    <svg className={className} viewBox="0 0 512 512" aria-hidden>
      <defs>
        <linearGradient id="vm-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#241447" />
          <stop offset="0.55" stopColor="#120b24" />
          <stop offset="1" stopColor="#07070a" />
        </linearGradient>
        <linearGradient id="vm-v" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9d5ff" />
          <stop offset="0.5" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#7c3aed" />
        </linearGradient>
      </defs>
      <rect x="16" y="16" width="480" height="480" rx="112" fill="url(#vm-bg)" stroke="#a78bfa" strokeOpacity="0.4" strokeWidth="6" />
      <path d="M132 150 L256 388 L380 150" fill="none" stroke="url(#vm-v)" strokeWidth="58" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M372 78 C378 112 388 122 422 128 C388 134 378 144 372 178 C366 144 356 134 322 128 C356 122 366 112 372 78 Z" fill="#f5f3ff" />
    </svg>
  )
}
