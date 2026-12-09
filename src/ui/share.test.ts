import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_AVATAR } from '../domain/avatar'
import type { Run } from '../domain/run'
import { settleChallenge } from '../domain/challenge'
import { formatNumber } from '../i18n'
import { fr } from '../i18n/fr'
import type { ChallengeDetail, ChallengePlayer } from '../lib/cloud'
import { challengeUrl, gameUrl } from '../state/challengeLink'

const mocks = vi.hoisted(() => ({
  host: {} as { challengeLinks?: { link(code: string): string | null } },
  shareImage: vi.fn(),
  shareText: vi.fn(),
  shareChallenge: vi.fn(),
  drawResultCard: vi.fn(),
  drawRecapCard: vi.fn(),
}))
vi.mock('../platform', () => ({ host: mocks.host }))
vi.mock('../lib/native', () => ({ shareImage: mocks.shareImage, shareText: mocks.shareText }))
vi.mock('../lib/cloud', () => ({ shareChallenge: mocks.shareChallenge }))
vi.mock('./resultCard', () => ({ drawResultCard: mocks.drawResultCard }))
vi.mock('./recapCard', () => ({ drawRecapCard: mocks.drawRecapCard }))

const { shareChallengeLink, shareRunResult } = await import('./share')

const PNG = new Blob(['png'], { type: 'image/png' })

function seat(id: string, score: number | null, me = false): ChallengePlayer {
  return {
    playerId: id,
    name: id,
    avatar: DEFAULT_AVATAR,
    me,
    bot: false,
    anonymous: false,
    playing: false,
    playedAt: score === null ? null : 1,
    score: score ?? 0,
    skips: 0,
    bestCombo: 0,
    // The standings are settled from the words, not from `score`.
    words:
      score === null
        ? []
        : [{ categoryId: 'pays', letter: 'B', key: `mot-${id}`, display: id, points: score, tier: 'rare', approximate: false, seconds: 1, at: 1 }],
  }
}

function detail(over: Partial<ChallengeDetail> = {}, players = [seat('lea', 300), seat('moi', 250, true)]): ChallengeDetail {
  return {
    id: 'c1',
    ownerName: 'Léa',
    owned: false,
    lang: 'fr',
    seed: 7,
    categoryIds: ['pays'],
    createdAt: 0,
    expiresAt: 0,
    finished: false,
    nextId: null,
    powersAllowed: false,
    tuning: null,
    name: null,
    open: true,
    code: 'K7X2Q9',
    reactions: [],
    players,
    ...over,
  }
}

const points = (value: number) => formatNumber(fr, value)
// What « moi » scores once settled against Léa: each word unique, so raised by the bonus.
const MINE = settleChallenge(detail().players).find((standing) => standing.playerId === 'moi')!.score

beforeEach(() => {
  delete mocks.host.challengeLinks
  for (const mock of [mocks.shareImage, mocks.shareText, mocks.shareChallenge, mocks.drawResultCard, mocks.drawRecapCard]) mock.mockReset()
  mocks.drawResultCard.mockResolvedValue(PNG)
  mocks.drawRecapCard.mockResolvedValue(PNG)
  mocks.shareImage.mockResolvedValue('shared')
  mocks.shareText.mockResolvedValue('shared')
})

describe('shareChallengeLink', () => {
  it('sends the sharer’s score and the link with the picture of their run, their rank on it', async () => {
    expect(await shareChallengeLink(fr, detail(), true)).toBe('shared')
    const link = challengeUrl('K7X2Q9')
    expect(mocks.shareImage).toHaveBeenCalledWith(PNG, fr.openChallenge.message(points(MINE), link), fr.openChallenge.shareChallenge)
    expect(mocks.drawResultCard.mock.calls[0]![0]).toMatchObject({ score: MINE, line: fr.openChallenge.card.rank(2, 2), brag: null })
    expect(mocks.shareText).not.toHaveBeenCalled()
    expect(mocks.shareChallenge).not.toHaveBeenCalled()
  })

  it('falls back on the text alone where no picture can leave', async () => {
    mocks.shareImage.mockResolvedValue(null)
    await shareChallengeLink(fr, detail(), true)
    expect(mocks.shareText).toHaveBeenCalledWith(fr.openChallenge.message(points(MINE), challengeUrl('K7X2Q9')))
  })

  it('shares the link without drawing anything when no picture is asked for', async () => {
    await shareChallengeLink(fr, detail(), false)
    expect(mocks.drawResultCard).not.toHaveBeenCalled()
    expect(mocks.shareText).toHaveBeenCalledWith(fr.openChallenge.message(points(MINE), challengeUrl('K7X2Q9')))
  })

  it('invites with the bare link before the sharer has played', async () => {
    await shareChallengeLink(fr, detail({}, [seat('lea', 300), seat('moi', null, true)]), true)
    expect(mocks.drawResultCard).not.toHaveBeenCalled()
    expect(mocks.shareText).toHaveBeenCalledWith(fr.openChallenge.messageFresh(challengeUrl('K7X2Q9')))
  })

  it('opens a friends’ challenge to its link on the first share, and says so when the server refuses', async () => {
    mocks.shareChallenge.mockResolvedValue('ABC234')
    await shareChallengeLink(fr, detail({ code: null, open: false }), false)
    expect(mocks.shareChallenge).toHaveBeenCalledWith('c1')
    expect(mocks.shareText).toHaveBeenCalledWith(fr.openChallenge.message(points(MINE), challengeUrl('ABC234')))

    mocks.shareChallenge.mockResolvedValue(null)
    expect(await shareChallengeLink(fr, detail({ code: null, open: false }), false)).toBe('closed')
  })

  it('shares a finished challenge as the card of its result, calling for a challenge of one’s own, without its link', async () => {
    await shareChallengeLink(fr, detail({ finished: true }), false)
    expect(mocks.shareChallenge).not.toHaveBeenCalled()
    const text = fr.openChallenge.messageOver(fr.openChallenge.card.rank(2, 2), points(MINE), gameUrl(false))
    expect(mocks.shareImage).toHaveBeenCalledWith(PNG, text, fr.openChallenge.shareChallenge)
    expect(mocks.drawRecapCard.mock.calls[0]![0]).toMatchObject({
      lead: fr.openChallenge.card.won('lea', points(settleChallenge(detail().players)[0]!.score)),
      standings: [{ rank: 1, name: 'lea', me: false }, { rank: 2, me: true }],
      call: fr.openChallenge.card.startCall,
    })
    expect(mocks.drawResultCard).not.toHaveBeenCalled()
  })

  it('keeps a portal’s player on its page: its own link, to the clipboard, no picture', async () => {
    mocks.host.challengeLinks = { link: (code) => `https://portal.example/game?defi=${code}` }
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    try {
      expect(await shareChallengeLink(fr, detail(), true)).toBe('copied')
      expect(writeText).toHaveBeenCalledWith(fr.openChallenge.message(points(MINE), 'https://portal.example/game?defi=K7X2Q9'))
      expect(mocks.drawResultCard).not.toHaveBeenCalled()
      expect(mocks.shareImage).not.toHaveBeenCalled()

      writeText.mockRejectedValue(new Error('denied'))
      expect(await shareChallengeLink(fr, detail(), true)).toBe('failed')

      // Its SDK makes no link: nothing is copied rather than a link off the portal.
      writeText.mockClear()
      mocks.host.challengeLinks = { link: () => null }
      expect(await shareChallengeLink(fr, detail(), true)).toBe('failed')
      expect(writeText).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('shareRunResult', () => {
  const found = (display: string, tier: string, points: number, approximate = false) => ({ display, tier, points, approximate })
  const run = {
    score: 412,
    found: [found('Chat', 'courant', 10), found('Ornithorynque', 'très rare', 92), found('Quokka', 'très rare', 120, true), found('Bhoutan', 'rare', 64)],
  } as unknown as Run

  it('brags of the rarest word found without help, and links to no challenge', async () => {
    await shareRunResult(fr, run, false)
    const card = mocks.drawResultCard.mock.calls[0]![0]
    expect(card).toMatchObject({ score: 412, line: fr.openChallenge.card.words(4), brag: fr.openChallenge.card.rare('Ornithorynque') })
    expect(card.tiers).toHaveLength(4)
    expect(mocks.shareImage).toHaveBeenCalledWith(PNG, fr.openChallenge.messageRun(points(412), gameUrl(false)), fr.openChallenge.shareResult)
  })

  it('says « record » on a record, and brags of nothing without a rare word', async () => {
    await shareRunResult(fr, { ...run, found: [found('Chat', 'courant', 10)] } as unknown as Run, true)
    expect(mocks.drawResultCard.mock.calls[0]![0]).toMatchObject({ line: fr.openChallenge.card.record, brag: null })
  })
})
