import type { ReactNode } from 'react'
import { Shape } from './bauhaus'
import { categoryMotif, type Tint } from './motifs'

const ring = { fill: 'none', stroke: 'currentColor' } as const
const hole = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`

/**
 * Each category drawn from the same circles, squares and triangles as the rest
 * of the poster, but arranged into its subject. One colour, a lighter second
 * layer for depth: the icon sits on a block of colour as often as on paper.
 */
const ICONS: Record<string, ReactNode> = {
  pays: (
    <>
      <circle cx="50" cy="50" r="42" {...ring} strokeWidth="8" />
      <ellipse cx="50" cy="50" rx="17" ry="42" {...ring} strokeWidth="7" />
      <path d="M8 50H92" {...ring} strokeWidth="7" />
      <path d="M15 29H85M15 71H85" {...ring} strokeWidth="5" opacity="0.55" />
    </>
  ),
  animaux: (
    <path
      fillRule="evenodd"
      d={`M12 94V34L28 8L44 30H56L72 8L88 34V94Z${hole(36, 56, 7)}${hole(64, 56, 7)}M44 70H56L50 79Z`}
    />
  ),
  couleurs: (
    <>
      <path d="M46 46H4A42 42 0 0 1 46 4Z" />
      <path d="M54 46V4A42 42 0 0 1 96 46Z" opacity="0.75" />
      <path d="M54 54H96A42 42 0 0 1 54 96Z" opacity="0.5" />
      <path d="M46 54V96A42 42 0 0 1 4 54Z" opacity="0.25" />
    </>
  ),
  'fruits-legumes': (
    <>
      <circle cx="37" cy="62" r="30" />
      <circle cx="63" cy="62" r="30" />
      <rect x="47" y="14" width="6" height="22" />
      <path d="M53 30C53 14 64 6 84 6C84 22 72 30 53 30Z" opacity="0.6" />
    </>
  ),
  metiers: (
    <>
      <path d="M12 10H70L88 24V36H12Z" />
      <rect x="40" y="36" width="16" height="58" opacity="0.6" />
    </>
  ),
  sports: (
    <>
      <path d="M20 4H42L60 40H38Z" opacity="0.6" />
      <path d="M80 4H58L40 40H62Z" opacity="0.6" />
      <path fillRule="evenodd" d={`${hole(50, 66, 30)}${hole(50, 66, 16)}`} />
      <circle cx="50" cy="66" r="9" />
    </>
  ),
  'corps-humain': (
    <>
      <path fillRule="evenodd" d={`M4 50C24 16 76 16 96 50C76 84 24 84 4 50Z${hole(50, 50, 20)}`} />
      <circle cx="50" cy="50" r="10" />
    </>
  ),
  matieres: (
    <>
      <rect x="4" y="8" width="44" height="24" />
      <rect x="52" y="8" width="44" height="24" />
      <g opacity="0.6">
        <rect x="4" y="38" width="20" height="24" />
        <rect x="28" y="38" width="44" height="24" />
        <rect x="76" y="38" width="20" height="24" />
      </g>
      <rect x="4" y="68" width="44" height="24" />
      <rect x="52" y="68" width="44" height="24" />
    </>
  ),
  capitales: (
    <>
      <path d="M50 6L96 30H4Z" />
      <g opacity="0.6">
        {[12, 32, 56, 76].map((x) => (
          <rect key={x} x={x} y="36" width="12" height="44" />
        ))}
      </g>
      <rect x="4" y="86" width="92" height="10" />
    </>
  ),
  marques: <path fillRule="evenodd" d={`M6 6H54L94 46L46 94L6 54Z${hole(28, 28, 9)}`} />,
  prenoms: (
    <>
      <path fillRule="evenodd" d="M4 22H96V90H4ZM40 30V38H60V30Z" />
      <rect x="44" y="6" width="12" height="20" />
      <g opacity="0.55">
        <rect x="16" y="52" width="68" height="10" />
        <rect x="16" y="70" width="44" height="10" />
      </g>
    </>
  ),
  objets: (
    <>
      <path d="M10 22H70V82A12 12 0 0 1 58 94H22A12 12 0 0 1 10 82Z" />
      <path d="M70 36H80A12 12 0 0 1 80 72H70" {...ring} strokeWidth="9" />
      <path d="M24 4V14M40 4V14M56 4V14" {...ring} strokeWidth="6" opacity="0.55" />
    </>
  ),
  plantes: (
    <>
      <path fillRule="evenodd" d="M50 4C84 24 84 58 50 78C16 58 16 24 50 4ZM47 20V66H53V20Z" />
      <rect x="47" y="76" width="6" height="18" opacity="0.55" />
      <rect x="26" y="90" width="48" height="6" opacity="0.55" />
    </>
  ),
  ingredients: (
    <>
      <path d="M14 38H86V78A14 14 0 0 1 72 92H28A14 14 0 0 1 14 78Z" />
      <rect x="4" y="46" width="10" height="10" />
      <rect x="86" y="46" width="10" height="10" />
      <g opacity="0.6">
        <rect x="10" y="24" width="80" height="10" />
        <rect x="44" y="8" width="12" height="16" />
      </g>
    </>
  ),
  lieux: (
    <path
      fillRule="evenodd"
      d="M50 96C50 96 84 56 84 36A34 34 0 1 0 16 36C16 56 50 96 50 96ZM37 36a13 13 0 1 0 26 0a13 13 0 1 0 -26 0Z"
    />
  ),
  'oiseaux-reptiles': (
    <>
      <path d="M10 46A38 38 0 0 0 86 46Z" />
      <path fillRule="evenodd" d={`${hole(68, 30, 16)}${hole(70, 27, 4)}`} />
      <path d="M83 22L98 30L83 37Z" />
      <path d="M12 46L2 26L30 46Z" opacity="0.6" />
      <g opacity="0.55">
        <rect x="34" y="82" width="6" height="14" />
        <rect x="56" y="82" width="6" height="14" />
      </g>
    </>
  ),
  'animaux-marins': (
    <>
      <path fillRule="evenodd" d={`M6 54Q40 14 76 54Q40 94 6 54Z${hole(28, 50, 5)}`} />
      <path d="M70 54L96 32V76Z" opacity="0.6" />
      <g opacity="0.55">
        <circle cx="66" cy="16" r="6" />
        <circle cx="80" cy="6" r="4" />
      </g>
    </>
  ),
  vetements: (
    <path d="M30 8L4 28L16 46L26 40V94H74V40L84 46L96 28L70 8C66 18 58 22 50 22C42 22 34 18 30 8Z" />
  ),
  locomotion: (
    <>
      <path d="M22 44L34 18H68L82 44Z" opacity="0.6" />
      <rect x="4" y="44" width="92" height="22" />
      <circle cx="26" cy="80" r="13" />
      <circle cx="74" cy="80" r="13" />
    </>
  ),
  meubles: (
    <>
      <rect x="22" y="22" width="56" height="30" opacity="0.6" />
      <rect x="4" y="40" width="18" height="44" />
      <rect x="78" y="40" width="18" height="44" />
      <rect x="22" y="56" width="56" height="28" />
      <g opacity="0.55">
        <rect x="8" y="84" width="8" height="10" />
        <rect x="84" y="84" width="8" height="10" />
      </g>
    </>
  ),
  electronique: (
    <>
      <path fillRule="evenodd" d="M14 10H86V68H14ZM22 18V60H78V18Z" />
      <rect x="22" y="18" width="56" height="42" opacity="0.3" />
      <path d="M4 76H96L88 90H12Z" opacity="0.6" />
    </>
  ),
  geographie: (
    <>
      <path d="M4 72L38 12L72 72Z" />
      <path d="M46 72L72 30L96 72Z" opacity="0.6" />
      <path d="M4 88Q16 78 28 88T52 88T76 88T100 88" {...ring} strokeWidth="8" opacity="0.55" />
    </>
  ),
  plats: (
    <>
      <path d="M6 54H94A44 40 0 0 1 66 90H34A44 40 0 0 1 6 54Z" />
      <path d="M34 8Q24 20 34 30T34 46M52 8Q42 20 52 30T52 46M70 8Q60 20 70 30T70 46" {...ring} strokeWidth="6" opacity="0.55" />
    </>
  ),
  musique: (
    <>
      <path d="M36 14L88 4V24L36 34Z" />
      <path d="M40 20V78M84 10V68" {...ring} strokeWidth="8" />
      <ellipse cx="28" cy="80" rx="17" ry="13" />
      <ellipse cx="72" cy="70" rx="17" ry="13" opacity="0.6" />
    </>
  ),
  langues: (
    <>
      <path d="M4 10H66V52H34L18 68V52H4Z" />
      <path d="M74 32H96V76H84V92L68 76H40V60H74Z" opacity="0.6" />
    </>
  ),
  films: (
    <>
      <path d="M6 42H94V90H6Z" opacity="0.6" />
      <path fillRule="evenodd" d="M4 24L88 6L92 22L8 40ZM22 24L30 31L42 28L34 21ZM50 18L58 25L70 22L62 15Z" />
      <path fillRule="evenodd" d="M6 42H94V56H6ZM22 45L16 53H30L36 45ZM52 45L46 53H60L66 45Z" />
    </>
  ),
}

interface CategoryIconProps {
  categoryId: string
  tint: Tint
  className?: string
}

/** A category's own picture; one the set does not draw yet falls back to its plain shape. */
export function CategoryIcon({ categoryId, tint, className = '' }: CategoryIconProps) {
  const icon = ICONS[categoryId]
  if (!icon) return <Shape kind={categoryMotif(categoryId).kind} tint={tint} className={className} />
  return (
    <svg
      className={`shape category-icon ${className}`}
      viewBox="0 0 100 100"
      fill="currentColor"
      aria-hidden="true"
      style={{ color: `var(--${tint})` }}
    >
      {icon}
    </svg>
  )
}
