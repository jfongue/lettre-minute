import { describe, expect, it } from 'vitest'
import { normalizeWord } from '../src/domain/text'
import type { WordRow } from '../src/domain/words'
import { applyReviews } from './reviewed-words'

const rowsOf = (...rows: WordRow[]) => new Map(rows.map((row) => [normalizeWord(row[0]), row]))

describe('the moderators’ decisions on a hand-written dictionary', () => {
  it('adds an accepted title at its real views, once', () => {
    const rows = rowsOf(['Titanic', 0, 0, '', 300])
    applyReviews(rows, { accepted: ['Fantômas', 'titanic'] }, () => 4)
    expect([...rows.values()]).toEqual([['Titanic', 0, 0, '', 300], ['Fantômas', 0, 0, '', 4]])
  })

  it('files an accepted spelling under its word, and drops one whose word is gone', () => {
    const rows = rowsOf(['Kuzco', 0, 0, '', 90])
    applyReviews(rows, { aliases: { 'Empereur mégalo': 'Kuzco', Perdu: 'Lost' } }, () => 0)
    expect(rows.get('empereur megalo')).toEqual(['Empereur mégalo', 0, 0, 'kuzco'])
    expect(rows.has('perdu')).toBe(false)
  })

  it('corrects a spelling, and removes a banned word with its forms', () => {
    const rows = rowsOf(['Shrec', 0, 0, '', 90], ['Zorro', 0, 0, '', 90], ['Masque de Zorro', 0, 0, 'zorro'])
    applyReviews(rows, { amended: [{ from: 'shrec', to: 'Shrek' }], banned: ['zorro'] }, () => 0)
    expect([...rows.values()].map(([display]) => display)).toEqual(['Shrek'])
  })
})
