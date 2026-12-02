import { describe, expect, it } from 'vitest'
import { DEFAULT_AVATAR } from '../domain/avatar'
import type { Run } from '../domain/run'
import type { ChallengePreview } from '../lib/cloud'
import { GUEST_ID, guestDetail } from './openChallenge'

const PREVIEW: ChallengePreview = {
  id: 'c1',
  code: 'K7X2Q9',
  ownerName: 'Léa',
  name: 'Le grand soir',
  lang: 'de',
  seed: 7,
  categoryIds: ['pays', 'couleurs'],
  powersAllowed: false,
  tuning: { 'run.seconds.solo': 45 },
  expiresAt: 1_000,
  finished: false,
  players: 12,
  played: 11,
  capacity: 30,
  ownerScore: 284,
  bestScore: 301,
  member: false,
}

const RUN = {
  score: 252,
  skips: 2,
  bestCombo: 4,
  found: [
    {
      prompt: { letter: 'B', categoryId: 'pays' },
      word: 'bhoutan',
      display: 'Bhoutan',
      points: 64,
      tier: 'rare',
      approximate: false,
      seconds: 3.2,
      at: 4.1,
    },
  ],
} as unknown as Run

describe('guestDetail', () => {
  it('plays the preview’s challenge as it stands: seed, lineup, rules, language', () => {
    const detail = guestDetail(PREVIEW, DEFAULT_AVATAR, null)
    expect(detail).toMatchObject({
      id: 'c1',
      code: 'K7X2Q9',
      ownerName: 'Léa',
      lang: 'de',
      seed: 7,
      categoryIds: ['pays', 'couleurs'],
      powersAllowed: false,
      tuning: { 'run.seconds.solo': 45 },
      open: true,
      owned: false,
      finished: false,
    })
  })

  it('seats the guest alone, anonymous, waiting to play', () => {
    const [guest, ...others] = guestDetail(PREVIEW, DEFAULT_AVATAR, null).players
    expect(others).toEqual([])
    expect(guest).toMatchObject({ playerId: GUEST_ID, me: true, anonymous: true, bot: false, playedAt: null, score: 0, words: [] })
  })

  it('shows the guest’s run once played, its words as a challenge keeps them', () => {
    const guest = guestDetail(PREVIEW, DEFAULT_AVATAR, RUN).players[0]!
    expect(guest.playedAt).not.toBeNull()
    expect(guest).toMatchObject({ score: 252, skips: 2, bestCombo: 4 })
    expect(guest.words).toEqual([
      { categoryId: 'pays', letter: 'B', key: 'bhoutan', display: 'Bhoutan', points: 64, tier: 'rare', approximate: false, seconds: 3.2, at: 4.1 },
    ])
  })
})
