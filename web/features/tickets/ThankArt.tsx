import { thanksFace, type Thanks } from './words'

/**
 * The picture on a thank-you card. Four small scenes from the place itself, drawn flat like a matchbox label, so that a card
 * looks like something to keep rather than a line in a report.
 */
export function ThankArt({ kind, className }: { kind: Thanks; className?: string }) {
  const { sky, ink, dot } = thanksFace[kind]
  return (
    <svg viewBox="0 0 280 132" className={className} preserveAspectRatio="xMidYMax slice" aria-hidden>
      <rect width="280" height="132" fill={sky} />
      {kind === 'quick' && (
        <>
          <circle cx="226" cy="38" r="20" fill={dot} />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <rect key={i} x="224.4" y="4" width="3.2" height="9" rx="1.6" fill={dot} transform={`rotate(${i * 45} 226 38)`} />)}
          <rect y="112" width="280" height="20" fill={ink} opacity="0.92" />
          {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={12 + i * 50} y="120" width="26" height="3.4" rx="1.7" fill={sky} />)}
          <g stroke={ink} strokeWidth="4" strokeLinecap="round">
            <path d="M22 66h34M12 80h28M30 94h22" />
          </g>
          {/* A scooter with a tool box, going faster than it should. */}
          <g transform="translate(72 40) skewX(-7)">
            <circle cx="22" cy="66" r="13" fill={ink} /><circle cx="22" cy="66" r="5" fill={sky} />
            <circle cx="98" cy="66" r="13" fill={ink} /><circle cx="98" cy="66" r="5" fill={sky} />
            <path d="M14 56c0-13 10-22 24-22h16c4 0 6 2 7 6l4 14h16l-8-34" fill="none" stroke={dot} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M66 15h16l3 9" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
            <rect x="8" y="12" width="28" height="19" rx="3" fill={ink} /><rect x="17" y="7" width="10" height="6" rx="2" fill="none" stroke={ink} strokeWidth="3" />
            <circle cx="52" cy="-6" r="9.5" fill={dot} /><path d="M50 4c8 0 12 5 13 12l1 12H44V12c0-5 2-8 6-8z" fill={ink} /><path d="M56 12l16 6" stroke={ink} strokeWidth="6" strokeLinecap="round" />
          </g>
        </>
      )}
      {kind === 'polite' && (
        <>
          {/* A doorway with a garland, a rangoli at its foot, and two hands joined. */}
          <rect y="116" width="280" height="16" fill={ink} opacity="0.9" />
          <path d="M84 116V52a56 56 0 0 1 112 0v64z" fill={ink} />
          <path d="M96 116V54a44 44 0 0 1 88 0v62z" fill="#fff" opacity="0.92" />
          {Array.from({ length: 11 }, (_, i) => {
            const a = Math.PI * (1 + i / 10)
            return <circle key={i} cx={140 + Math.cos(a) * 50} cy={54 + Math.sin(a) * 50} r="6.2" fill={i % 2 ? '#f2b61c' : '#e9762b'} />
          })}
          <g fill={dot}>
            <path d="M139 100V68c0-9-3-16-9-22-2 12-9 20-12 31-2 9 4 18 14 23z" /><path d="M141 100V68c0-9 3-16 9-22 2 12 9 20 12 31 2 9-4 18-14 23z" />
            <rect x="126" y="98" width="28" height="12" rx="3" />
          </g>
          <path d="M140 60v38" stroke="#fff" strokeWidth="2" opacity="0.6" />
          {[-1, 1].map((s) => <g key={s} transform={`translate(${140 + s * 98} 92)`}><path d="M0 24V6" stroke={ink} strokeWidth="4" /><circle cy="-2" r="12" fill="#5fa05a" /><circle cx={7 * s} cy="8" r="8" fill="#4c8a49" /><rect x="-9" y="14" width="18" height="12" rx="2" fill="#c96a2b" /></g>)}
        </>
      )}
      {kind === 'neat' && (
        <>
          {/* A floor so clean the bucket is mirrored in it. */}
          <rect y="78" width="280" height="54" fill="#fff" opacity="0.62" />
          <g stroke={ink} strokeOpacity="0.22" strokeWidth="1.6"><path d="M0 78h280M0 98h280M0 122h280M140 78v54M92 78L60 132M188 78l32 54M40 78l-54 54M240 78l54 54" /></g>
          <g transform="translate(112 34)">
            <g opacity="0.2" transform="matrix(1 0 0 -0.7 0 100)"><path d="M4 18h48l-6 42H10z" fill={ink} /></g>
            <path d="M6 20C6-6 50-6 50 20" fill="none" stroke={ink} strokeWidth="4" /><path d="M2 18h52l-7 44H9z" fill={dot} /><rect x="-1" y="14" width="58" height="8" rx="4" fill={ink} />
            <path d="M74 60L48-26" stroke={ink} strokeWidth="5" strokeLinecap="round" /><path d="M66 50l22-7c5 9 8 15 8 21H66c-2-5-2-10 0-14z" fill={ink} /><path d="M74 52l2 12M81 50l3 14" stroke={sky} strokeWidth="2" />
          </g>
          {([[58, 40, 11], [226, 34, 14], [88, 68, 6], [204, 66, 7], [40, 74, 5]] as const).map(([x, y, r], i) => <path key={i} d={`M${x} ${y - r}l${r * 0.28} ${r * 0.72} ${r * 0.72} ${r * 0.28}-${r * 0.72} ${r * 0.28}-${r * 0.28} ${r * 0.72}-${r * 0.28}-${r * 0.72}-${r * 0.72}-${r * 0.28} ${r * 0.72}-${r * 0.28}z`} fill={i % 2 ? '#fff' : dot} />)}
        </>
      )}
      {kind === 'extra_mile' && (
        <>
          <circle cx="64" cy="42" r="19" fill="#ffd66b" />
          <path d="M-6 104l58-46 40 30 58-62 66 66 34-26 42 38v28H-6z" fill={ink} opacity="0.22" />
          <path d="M-6 118c60-30 110-34 150-26s90 6 142-14v54H-6z" fill={ink} opacity="0.9" />
          {/* The road goes past the last milestone, and somebody has walked on. */}
          <path d="M96 134c10-26 60-22 78-34 12-8 2-16 16-24" fill="none" stroke="#fff" strokeWidth="13" strokeLinecap="round" />
          <path d="M96 134c10-26 60-22 78-34 12-8 2-16 16-24" fill="none" stroke={dot} strokeWidth="2.4" strokeDasharray="7 7" strokeLinecap="round" />
          <g transform="translate(116 82)"><path d="M0 26V8a9 9 0 0 1 18 0v18z" fill="#fff" /><path d="M0 11V8a9 9 0 0 1 18 0v3z" fill="#ffd66b" /></g>
          <g transform="translate(200 34)"><path d="M0 42V0" stroke={ink} strokeWidth="4" strokeLinecap="round" /><path d="M2 1l27 8L2 18z" fill={dot} /></g>
          <g transform="translate(180 48)"><circle cx="0" cy="0" r="5.4" fill={dot} /><path d="M-5 7h10l2 13h-14z" fill="#fff" /><path d="M-3 20l-3 10M3 20l4 9" stroke="#fff" strokeWidth="4" strokeLinecap="round" /><path d="M5 10l8-6" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" /></g>
        </>
      )}
    </svg>
  )
}
