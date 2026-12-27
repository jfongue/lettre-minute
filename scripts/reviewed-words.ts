import { compactWord, normalizeWord } from '../src/domain/text.ts'
import type { WordRow } from '../src/domain/words.ts'
import { applyAmendments, type Amendment } from './amended-words.ts'

/** What the moderators settled for one category, as the import's snapshots keep it. */
export interface Reviews {
  accepted?: readonly string[]
  /** Other spelling → the word it spells. */
  aliases?: Readonly<Record<string, string>>
  amended?: readonly Amendment[]
  banned?: readonly string[]
}

/**
 * Brings the moderators' decisions into a dictionary written by hand, which
 * the import never rebuilds. An accepted word keeps its real views, without
 * the floor of the listed ones: a player proposed it because it is rarer.
 */
export function applyReviews(rows: Map<string, WordRow>, reviews: Reviews, viewsOf: (word: string) => number): void {
  const held = new Set([...rows.values()].map(([display]) => compactWord(display)))
  const add = (word: string, row: WordRow) => {
    if (held.has(compactWord(word))) return
    held.add(compactWord(word))
    rows.set(normalizeWord(word), row)
  }
  for (const word of reviews.accepted ?? []) add(word, [word, 0, 0, '', viewsOf(word)])
  for (const [alias, word] of Object.entries(reviews.aliases ?? {})) {
    const row = rows.get(normalizeWord(word))
    if (row) add(alias, [alias, 0, 0, row[3] || normalizeWord(word)])
  }
  applyAmendments(rows, reviews.amended ?? [])
  for (const key of reviews.banned ?? []) {
    rows.delete(key)
    for (const [form, row] of [...rows]) if (row[3] === key) rows.delete(form)
  }
}
