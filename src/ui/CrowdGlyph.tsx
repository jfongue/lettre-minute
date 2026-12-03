import type { CSSProperties } from 'react'
import { Shape } from './bauhaus'

/**
 * A few players in shapes, side by side: what an open challenge gathers. The
 * button that launches one carries it as « Rejouer » carries its play glyph,
 * and the announcement shows it larger, each shape bobbing in turn.
 */
const CROWD = [
  ['circle', 'red'],
  ['triangle', 'blue'],
  ['square', 'yellow'],
  ['circle', 'green'],
  ['triangle', 'red'],
] as const

// On a blue button, no blue shape: it would vanish into it.
const ON_BLUE = [
  ['circle', 'red'],
  ['triangle', 'yellow'],
  ['square', 'paper'],
] as const

export function CrowdGlyph({ count = 3, onBlue = false, className = '' }: { count?: number; onBlue?: boolean; className?: string }) {
  const crowd = onBlue ? ON_BLUE : CROWD
  return (
    <span className={`crowd-glyph ${className}`} aria-hidden="true">
      {crowd.slice(0, count).map(([kind, tint], index) => (
        <span key={index} className="crowd-glyph__one" style={{ '--i': index } as CSSProperties}>
          <Shape kind={kind} tint={tint} />
        </span>
      ))}
    </span>
  )
}
