import { useMemo } from 'react'
import { encode } from 'uqr'

/** Always dark on white, whatever the theme: scanners need it. */
export function Qr({ text, size = 200, label }: { text: string; size?: number; label: string }) {
  const { path, n } = useMemo(() => {
    const { data, size: count } = encode(text, { border: 0, ecc: 'M' })
    let d = ''
    data.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (!row[x]) continue
        let run = 1
        while (row[x + run]) run++
        d += `M${x} ${y}h${run}v1h-${run}z`
        x += run
      }
    })
    return { path: d, n: count }
  }, [text])
  return (
    <span className="inline-block rounded-2xl bg-white p-3.5" style={{ width: size + 28 }}>
      <svg viewBox={`0 0 ${n} ${n}`} width={size} height={size} role="img" aria-label={label} shapeRendering="crispEdges">
        <path d={path} fill="#0b120e" />
      </svg>
    </span>
  )
}
