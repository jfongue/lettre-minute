import type { RarityTier } from '../domain/rarity'
import { BLUE, FONT, GREEN, INK, INK_FAINT, PAPER, PAPER_2, PINK, RED, TIER_COLORS, YELLOW, fit, loadCardFonts, paintPoster } from './resultCard'

/**
 * The picture of a finished challenge, as its recap page reads: the final
 * standings, every player down to the thirtieth, the trophies, and the
 * sharer's words with what each paid. Unlike `ResultCard`, it names words:
 * the challenge is over, there is nothing left to spoil. As tall as it needs,
 * 1080 wide; every text comes ready, in the sharer's language.
 */
export interface RecapCard {
  appName: readonly [string, string]
  /** « Défi de Léa », over the categories it dealt. */
  title: string
  categories: readonly string[]
  /** « Léa gagne avec 280 pts », the first thing the recap says. */
  lead: string
  standingsTitle: string
  points: string
  standings: readonly { rank: number; name: string; score: number; me: boolean }[]
  trophiesTitle: string
  trophies: readonly { name: string; who: string; line: string; tint: CardTint }[]
  wordsTitle: string
  words: readonly { letter: string; display: string; category: string; points: number; tier: RarityTier; note: string }[]
  call: string
  tagline: string
}

export type CardTint = 'red' | 'blue' | 'yellow' | 'green' | 'pink'

const TINTS: Record<CardTint, string> = { red: RED, blue: BLUE, yellow: YELLOW, green: GREEN, pink: PINK }

const WIDTH = 1080
const MARGIN = 80
const INNER = WIDTH - 2 * MARGIN
const ROW = 64
const WORD_ROW = 78
const TROPHY_ROW = 112
const BAND = 230

/** Height of each block, so the canvas is cut to the content before anything is drawn. */
function measure(card: RecapCard, tile: number): number {
  let height = tile + 330
  height += 90 + card.standings.length * ROW
  if (card.trophies.length > 0) height += 110 + card.trophies.length * TROPHY_ROW
  if (card.words.length > 0) height += 110 + Math.ceil(card.words.length / 2) * WORD_ROW
  return height + 60 + BAND
}

function section(c: CanvasRenderingContext2D, title: string, y: number): number {
  c.fillStyle = RED
  c.fillRect(MARGIN, y - 26, 18, 18)
  c.fillStyle = INK
  c.font = `700 30px ${FONT}`
  c.letterSpacing = '4px'
  c.fillText(title.toUpperCase(), MARGIN + 34, y - 8)
  c.letterSpacing = '0px'
  return y + 40
}

/** Writes `text` cut with an ellipsis to `width`, in the font already set. */
function clip(c: CanvasRenderingContext2D, text: string, x: number, y: number, width: number): void {
  if (c.measureText(text).width <= width) {
    c.fillText(text, x, y)
    return
  }
  let cut = text
  while (cut.length > 1 && c.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1)
  c.fillText(`${cut}…`, x, y)
}

/** The recap as a PNG; null where the browser cannot draw one. */
export async function drawRecapCard(card: RecapCard): Promise<Blob | null> {
  try {
    await loadCardFonts()
    const canvas = document.createElement('canvas')
    canvas.width = WIDTH
    const probe = canvas.getContext('2d')
    if (!probe) return null
    canvas.height = measure(card, WIDTH / 5)
    const c = canvas.getContext('2d')!
    c.fillStyle = PAPER
    c.fillRect(0, 0, WIDTH, canvas.height)
    const tile = paintPoster(c, WIDTH)
    c.textBaseline = 'alphabetic'

    // The head: the game, the challenge, its categories, who won.
    let y = tile + 90
    c.fillStyle = INK
    c.font = `700 40px ${FONT}`
    c.letterSpacing = '6px'
    c.fillText(`${card.appName[0]} ${card.appName[1]}`.toUpperCase(), MARGIN, y)
    c.letterSpacing = '0px'
    y += 90
    fit(c, card.title, 700, 76, INNER)
    c.fillText(card.title, MARGIN, y)
    y += 60
    c.font = `600 30px ${FONT}`
    c.fillStyle = INK_FAINT
    clip(c, card.categories.join(' · '), MARGIN, y, INNER)
    y += 90
    fit(c, card.lead, 700, 56, INNER)
    c.fillStyle = RED
    c.fillText(card.lead, MARGIN, y)
    y += 90

    // Every standing, the sharer's on the yellow of the screen.
    y = section(c, card.standingsTitle, y)
    for (const row of card.standings) {
      if (row.me) {
        c.fillStyle = YELLOW
        c.fillRect(MARGIN - 16, y - 4, INNER + 32, ROW - 6)
      } else {
        c.fillStyle = PAPER_2
        c.fillRect(MARGIN, y + ROW - 7, INNER, 2)
      }
      const base = y + ROW / 2 + 12
      c.fillStyle = INK
      c.font = `700 34px ${FONT}`
      c.textAlign = 'right'
      c.fillText(String(row.rank), MARGIN + 50, base)
      c.textAlign = 'left'
      c.font = `${row.me ? 700 : 500} 34px ${FONT}`
      clip(c, row.name, MARGIN + 80, base, INNER - 330)
      c.textAlign = 'right'
      c.font = `700 36px ${FONT}`
      c.fillText(`${row.score.toLocaleString()} ${card.points}`, MARGIN + INNER, base)
      c.textAlign = 'left'
      y += ROW
    }

    if (card.trophies.length > 0) {
      y = section(c, card.trophiesTitle, y + 70)
      for (const trophy of card.trophies) {
        c.fillStyle = TINTS[trophy.tint]
        c.fillRect(MARGIN, y, 72, 72)
        c.fillStyle = INK
        c.font = `700 34px ${FONT}`
        clip(c, `${trophy.name} · ${trophy.who}`, MARGIN + 100, y + 30, INNER - 100)
        c.font = `500 28px ${FONT}`
        c.fillStyle = INK_FAINT
        clip(c, trophy.line, MARGIN + 100, y + 70, INNER - 100)
        y += TROPHY_ROW
      }
    }

    if (card.words.length > 0) {
      y = section(c, card.wordsTitle, y + 70)
      const column = (INNER - 40) / 2
      card.words.forEach((word, index) => {
        const x = MARGIN + (index % 2) * (column + 40)
        const top = y + Math.floor(index / 2) * WORD_ROW
        c.fillStyle = TIER_COLORS[word.tier]
        c.fillRect(x, top, 56, 56)
        c.fillStyle = word.tier === 'courant' || word.tier === 'très rare' ? INK : PAPER
        c.font = `700 32px ${FONT}`
        c.textAlign = 'center'
        c.fillText(word.letter, x + 28, top + 40)
        c.textAlign = 'right'
        c.fillStyle = INK
        c.font = `700 32px ${FONT}`
        c.fillText(`+${word.points}`, x + column, top + 30)
        const pointsWidth = c.measureText(`+${word.points}`).width
        c.textAlign = 'left'
        clip(c, word.display, x + 74, top + 30, column - 74 - pointsWidth - 16)
        c.font = `500 24px ${FONT}`
        c.fillStyle = INK_FAINT
        clip(c, word.note ? `${word.category} · ${word.note}` : word.category, x + 74, top + 62, column - 74)
      })
      y += Math.ceil(card.words.length / 2) * WORD_ROW
    }

    const band = canvas.height - BAND
    c.fillStyle = INK
    c.fillRect(0, band, WIDTH, BAND)
    c.fillStyle = PAPER
    fit(c, card.call, 700, 84, INNER)
    c.fillText(card.call, MARGIN, band + 110)
    c.fillStyle = INK_FAINT
    fit(c, card.tagline, 500, 40, INNER)
    c.fillText(card.tagline, MARGIN, band + 175)

    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  } catch {
    return null
  }
}
