import { describe, expect, it } from 'vitest'
import { bannedByLang, communityWithoutBanned, type Decided } from './ban-words.ts'

const decision = (category_id: string, word: string, kind: string, decided_at: string): Decided => ({ category_id, word, kind, decided_at })

describe('communityWithoutBanned', () => {
  const words = { fr: { couleurs: ['Pâle', 'Ocre'], pays: ['Hawaii'] }, en: { couleurs: ['Pale'] } }

  it('drops a word banned since, whatever its accents, in its own language and category only', () => {
    const bans = bannedByLang([decision('couleurs', 'pâle', 'ban', '2026-12-20')])
    expect(communityWithoutBanned(words, bans)).toEqual({ fr: { couleurs: ['Ocre'], pays: ['Hawaii'] }, en: { couleurs: ['Pale'] } })
  })

  it('keeps a word an addition brought back after its ban', () => {
    const bans = bannedByLang([decision('pays', 'hawaii', 'ban', '2026-12-01'), decision('pays', 'hawaii', 'add', '2026-12-02')])
    expect(communityWithoutBanned(words, bans)).toEqual(words)
  })
})
