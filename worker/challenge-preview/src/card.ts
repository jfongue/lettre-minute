/**
 * The picture under a challenge's link, 1200 × 630 as Open Graph wants it:
 * the game's paper palette and poster shapes, as src/ui/resultCard.ts draws a
 * result, with who challenges, the score to beat and the categories. Laid out
 * by satori (a tree of flex boxes to SVG, text set as paths from the fonts it
 * is given) and rasterised by resvg; both are WebAssembly the caller starts.
 */

export const WIDTH = 1200
export const HEIGHT = 630

const PAPER = '#f2ecdf'
const PAPER_2 = '#e6ddca'
const INK = '#151515'
const INK_FAINT = '#6f6a5f'
const RED = '#e0402a'
const BLUE = '#1f48c7'
const YELLOW = '#f4b41a'
const GREEN = '#17614c'
const PINK = '#f1a3b3'

const TINTS: Record<string, string> = { paper: PAPER, ink: INK, red: RED, blue: BLUE, yellow: YELLOW, green: GREEN, pink: PINK }

// The home poster's first row, as the invitation page draws it (src/invite.ts).
const POSTER: readonly [shape: string, tint: string, ground: string][] = [
  ['<path d="M0 0H100A100 100 0 0 1 0 100Z"/>', 'yellow', 'blue'],
  ['<circle cx="50" cy="50" r="50"/>', 'red', 'paper'],
  ['<rect width="100" height="20"/><rect y="40" width="100" height="20"/><rect y="80" width="100" height="20"/>', 'ink', 'pink'],
  ['<path d="M0 100V50A50 50 0 0 1 100 50V100Z"/>', 'green', 'yellow'],
  ['<path d="M50 0L100 100H0Z"/>', 'blue', 'paper'],
]

export interface CardText {
  /** The game's name in the challenge's language, both words. */
  appName: readonly [string, string]
  /** « <owner> te défie » around the name, or the anonymous line alone. */
  lead: readonly [string, string]
  owner: string | null
  leadAnonymous: string
  /** Formatted, or null before anyone has played: the picture then says only who challenges. */
  points: string | null
  pts: string
  inSeconds: string
  categories: readonly string[]
  footer: string
}

/** A satori element: plain objects, so that neither React nor JSX is needed. */
export interface Node {
  type: string
  props: Record<string, unknown> & { style?: Record<string, unknown>; children?: unknown }
}

function box(style: Record<string, unknown>, children?: unknown): Node {
  return { type: 'div', props: { style: { display: 'flex', ...style }, children } }
}

function tile(shape: string, tint: string, ground: string, size: number): Node {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="${TINTS[tint]}">${shape}</svg>`
  return box({ width: size, height: size, backgroundColor: TINTS[ground] }, {
    type: 'img',
    props: { src: `data:image/svg+xml,${encodeURIComponent(svg)}`, width: size, height: size },
  })
}

/** The tree satori lays out; pure, so a test reads what the picture says. */
export function cardTree(text: CardText): Node {
  const side = HEIGHT / POSTER.length
  const lead = text.owner
    ? [
        text.lead[0] ? box({}, text.lead[0]) : null,
        box({ color: RED, marginRight: text.lead[1].startsWith(' ') ? 14 : 0 }, text.owner),
        box({}, text.lead[1].trim()),
      ].filter(Boolean)
    : text.leadAnonymous
  return box({ width: WIDTH, height: HEIGHT, backgroundColor: PAPER, fontFamily: 'Jost, Jost Ext', color: INK }, [
    box({ flexDirection: 'column', width: side, height: HEIGHT }, POSTER.map(([shape, tint, ground]) => tile(shape, tint, ground, side))),
    box({ flexDirection: 'column', flexGrow: 1, padding: '48px 64px 40px 64px', justifyContent: 'space-between' }, [
      box({ flexDirection: 'column' }, [
        box({ fontSize: 30, fontWeight: 700, letterSpacing: 6 }, `${text.appName[0]} ${text.appName[1]}`.toUpperCase()),
        box({ fontSize: lead === text.leadAnonymous ? 58 : 62, fontWeight: 700, marginTop: 28, flexWrap: 'wrap', lineHeight: 1.1 }, lead),
      ]),
      text.points
        ? box({ flexDirection: 'column' }, [
            box({ alignItems: 'flex-end' }, [
              // Jost has no narrow no-break space, which French digits are grouped by.
              box({ fontSize: 180, fontWeight: 700, color: RED, lineHeight: 0.9, marginLeft: -6 }, text.points.replace(/[\u202f\u00a0]/g, ' ')),
              box({ fontSize: 52, fontWeight: 700, marginLeft: 16, marginBottom: 12 }, text.pts),
            ]),
            box({ fontSize: 36, fontWeight: 500, marginTop: 8 }, text.inSeconds),
          ])
        : box({}, ''),
      box({ flexDirection: 'column' }, [
        box(
          { flexWrap: 'wrap', marginBottom: 18 },
          text.categories.slice(0, 6).map((label) =>
            box({ fontSize: 26, fontWeight: 500, backgroundColor: PAPER_2, padding: '6px 16px', marginRight: 12, marginTop: 10 }, label),
          ),
        ),
        box({ fontSize: 26, fontWeight: 500, color: INK_FAINT }, text.footer),
      ]),
    ]),
  ])
}

export interface Font {
  name: string
  data: ArrayBuffer
  weight: 500 | 700
  style: 'normal'
}

type Satori = (tree: Node, options: { width: number; height: number; fonts: Font[] }) => Promise<string>
interface ResvgClass {
  new (svg: string, options: { fitTo: { mode: 'width'; value: number } }): { render(): { asPng(): Uint8Array } }
}

/** The PNG, given satori and resvg already started; the caller owns their WebAssembly. */
export async function renderCard(text: CardText, fonts: Font[], satori: Satori, Resvg: ResvgClass): Promise<Uint8Array> {
  const svg = await satori(cardTree(text), { width: WIDTH, height: HEIGHT, fonts })
  return new Resvg(svg, { fitTo: { mode: 'width', value: WIDTH } }).render().asPng()
}
