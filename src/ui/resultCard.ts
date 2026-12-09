import type { RarityTier } from '../domain/rarity'

/**
 * The picture a player shares after a run or a running challenge: drawn on a canvas,
 * in the paper theme whatever the device's, at the size a chat shows whole
 * (1080 × 1350). No word of a challenge is written on it — the grid tells
 * the rarity of each find, not what it was — so it spoils nothing for those
 * who have yet to play.
 */
export interface ResultCard {
  appName: readonly [string, string]
  score: number
  points: string
  /** Under the score: the rank in a challenge, the words of a run, a record. */
  line: string
  /** One cell per word found, in the order found. */
  tiers: readonly { tier: RarityTier; approximate: boolean }[]
  /** A rare word worth bragging about; never set for a challenge. */
  brag: string | null
  call: string
  tagline: string
}

const WIDTH = 1080
const HEIGHT = 1350
export const PAPER = '#f2ecdf'
export const PAPER_2 = '#e6ddca'
export const INK = '#151515'
export const INK_FAINT = '#8a8478'
export const RED = '#e0402a'
export const BLUE = '#1f48c7'
export const YELLOW = '#f4b41a'
export const GREEN = '#17614c'
export const PINK = '#f1a3b3'
export const FONT = "'Jost Variable', Futura, 'Century Gothic', system-ui, sans-serif"

// As the game tints the tiers (`TIER_TINTS`, bauhaus.tsx): a common word in faint ink.
export const TIER_COLORS: Record<RarityTier, string> = { courant: PAPER_2, 'peu commun': BLUE, rare: RED, 'très rare': YELLOW }

type Draw = (context: CanvasRenderingContext2D, x: number, y: number, size: number) => void

// The home poster's first row, as the invitation page draws it.
const POSTER: readonly [Draw, string, string][] = [
  [
    (c, x, y, s) => {
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + s, y)
      c.arc(x, y, s, 0, Math.PI / 2)
      c.closePath()
      c.fill()
    },
    YELLOW,
    BLUE,
  ],
  [
    (c, x, y, s) => {
      c.beginPath()
      c.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2)
      c.fill()
    },
    RED,
    PAPER,
  ],
  [
    (c, x, y, s) => {
      for (const top of [0, 0.4, 0.8]) c.fillRect(x, y + top * s, s, 0.2 * s)
    },
    INK,
    PINK,
  ],
  [
    (c, x, y, s) => {
      c.beginPath()
      c.moveTo(x, y + s)
      c.lineTo(x, y + s / 2)
      c.arc(x + s / 2, y + s / 2, s / 2, Math.PI, 0)
      c.lineTo(x + s, y + s)
      c.closePath()
      c.fill()
    },
    GREEN,
    YELLOW,
  ],
  [
    (c, x, y, s) => {
      c.beginPath()
      c.moveTo(x + s / 2, y)
      c.lineTo(x + s, y + s)
      c.lineTo(x, y + s)
      c.closePath()
      c.fill()
    },
    BLUE,
    PAPER,
  ],
]

export function fit(context: CanvasRenderingContext2D, text: string, weight: number, size: number, width: number): void {
  let font = size
  context.font = `${weight} ${font}px ${FONT}`
  while (font > 24 && context.measureText(text).width > width) {
    font -= 4
    context.font = `${weight} ${font}px ${FONT}`
  }
}

/** The poster's row across the top of a card `width` wide; returns its height. */
export function paintPoster(c: CanvasRenderingContext2D, width: number): number {
  const tile = width / POSTER.length
  POSTER.forEach(([draw, tint, ground], index) => {
    c.fillStyle = ground
    c.fillRect(index * tile, 0, tile, tile)
    c.fillStyle = tint
    draw(c, index * tile, 0, tile)
  })
  return tile
}

/** The fonts a card is drawn in, loaded before it is. */
export function loadCardFonts(): Promise<unknown> {
  return Promise.all([document.fonts.load(`700 200px 'Jost Variable'`), document.fonts.load(`500 40px 'Jost Variable'`)]).catch(() => [])
}

/** The card as a PNG; null where the browser cannot draw one. */
export async function drawResultCard(card: ResultCard): Promise<Blob | null> {
  try {
    await loadCardFonts()
    const canvas = document.createElement('canvas')
    canvas.width = WIDTH
    canvas.height = HEIGHT
    const c = canvas.getContext('2d')
    if (!c) return null
    c.fillStyle = PAPER
    c.fillRect(0, 0, WIDTH, HEIGHT)

    const tile = paintPoster(c, WIDTH)

    const margin = 90
    const inner = WIDTH - 2 * margin
    c.textBaseline = 'alphabetic'
    c.textAlign = 'left'
    c.fillStyle = INK
    c.font = `700 44px ${FONT}`
    c.letterSpacing = '6px'
    c.fillText(`${card.appName[0]} ${card.appName[1]}`.toUpperCase(), margin, tile + 110)
    c.letterSpacing = '0px'

    const score = card.score.toLocaleString()
    fit(c, score, 700, 300, inner - 160)
    c.fillStyle = RED
    c.fillText(score, margin - 8, tile + 420)
    const scoreWidth = c.measureText(score).width
    c.font = `600 64px ${FONT}`
    c.fillStyle = INK
    c.fillText(card.points, margin + scoreWidth + 12, tile + 420)

    fit(c, card.line, 600, 56, inner)
    c.fillText(card.line, margin, tile + 510)

    const cells = card.tiers.slice(0, 40)
    const per = 10
    const gap = 14
    const cell = (inner - gap * (per - 1)) / per
    let y = tile + 570
    cells.forEach((found, index) => {
      const column = index % per
      const row = Math.floor(index / per)
      c.fillStyle = found.approximate ? PAPER_2 : TIER_COLORS[found.tier]
      c.fillRect(margin + column * (cell + gap), y + row * (cell + gap), cell, cell)
    })
    y += Math.max(1, Math.ceil(cells.length / per)) * (cell + gap) + 40

    if (card.brag) {
      fit(c, card.brag, 500, 48, inner)
      c.fillStyle = INK
      c.fillText(card.brag, margin, y + 40)
    }

    const band = 230
    c.fillStyle = INK
    c.fillRect(0, HEIGHT - band, WIDTH, band)
    c.fillStyle = PAPER
    fit(c, card.call, 700, 84, inner)
    c.fillText(card.call, margin, HEIGHT - band + 110)
    c.fillStyle = INK_FAINT
    fit(c, card.tagline, 500, 40, inner)
    c.fillText(card.tagline, margin, HEIGHT - band + 175)

    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  } catch {
    return null
  }
}
