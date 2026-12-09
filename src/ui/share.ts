import { createContext, useContext } from 'react'
import { awardTrophies, settleChallenge, type Standing } from '../domain/challenge'
import type { RarityTier } from '../domain/rarity'
import { capitalized } from '../domain/text'
import type { Run } from '../domain/run'
import { categoryText, formatNumber, type Messages } from '../i18n'
import { shareChallenge, type ChallengeDetail } from '../lib/cloud'
import { shareImage, shareText, type ShareOutcome } from '../lib/native'
import { host } from '../platform'
import { challengeUrl, gameUrl } from '../state/challengeLink'
import { drawRecapCard, type CardTint, type RecapCard } from './recapCard'
import { drawResultCard, type ResultCard } from './resultCard'
import { TROPHY_TINTS } from './TrophyIcon'

/**
 * Sharing an open challenge (0133) and a result. A host with links of its
 * own (CrazyGames) keeps the player on its page: its link goes to the
 * clipboard, never to a share sheet, and no picture leaves.
 */
export type ShareFeedback = ShareOutcome | 'closed'

/** What the screens of a challenge reach for, provided by the app; absent on the debug board. */
export interface OpenChallengeActions {
  /** Signs an anonymous player in, the host's way; absent once they have a name. */
  onSignIn?(): void
  /** The run of a guest still waiting for an account to reach its challenge. */
  guestPending?: boolean
}

export const OpenChallengeContext = createContext<OpenChallengeActions>({})

export function useOpenChallenge(): OpenChallengeActions {
  return useContext(OpenChallengeContext)
}

/** Null on a host with links of its own that cannot make one: its players never get a link off its page. */
function linkOf(code: string, detail: ChallengeDetail): string | null {
  if (host.challengeLinks) return host.challengeLinks.link(code)
  const me = detail.players.find((player) => player.me)
  const from = me && !me.anonymous && !me.bot ? me.name : null
  return challengeUrl(code, { from, lang: detail.lang })
}

async function copy(text: string): Promise<ShareFeedback> {
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}

async function send(text: string, card: ResultCard | (() => Promise<Blob | null>) | null, title: string): Promise<ShareFeedback> {
  if (host.challengeLinks) return copy(text)
  const png = !card ? null : typeof card === 'function' ? await card() : await drawResultCard(card)
  const pictured = png ? await shareImage(png, text, title) : null
  return pictured ?? shareText(text)
}

function cardOf(t: Messages, score: number, line: string, tiers: ResultCard['tiers'], brag: string | null, call: string): ResultCard {
  return {
    appName: t.appName,
    score,
    points: t.openChallenge.card.points,
    line,
    tiers,
    brag,
    call,
    tagline: t.openChallenge.card.tagline,
  }
}

/** What a challenge's link carries: its text, the link alone, and the sharer's standing once they played. */
export interface ChallengeMessage {
  text: string
  link: string | null
  mine: { score: number; rank: number; of: number; words: Standing['words'] } | null
}

/**
 * The text a challenge goes out with: the sharer's score when they have
 * played, the link while it runs. The first ask opens the challenge to the link.
 */
export async function challengeMessage(t: Messages, detail: ChallengeDetail): Promise<ChallengeMessage | 'closed' | 'failed'> {
  // Once over, its link leads nowhere: the result goes with the game's page.
  const code = detail.finished ? null : (detail.code ?? (await shareChallenge(detail.id)))
  if (!code && !detail.finished) return 'closed'
  const link = code ? linkOf(code, detail) : null
  if (code && !link) return 'failed'
  const standings = settleChallenge(detail.players)
  const index = standings.findIndex((standing) => detail.players.find((player) => player.me)?.playerId === standing.playerId)
  const standing = index >= 0 ? standings[index]! : null
  if (!standing) return link ? { text: t.openChallenge.messageFresh(link), link, mine: null } : 'closed'
  const points = formatNumber(t, standing.score)
  return {
    // Fini, le défi ne s'invite plus : son bilan pousse à lancer le sien.
    text: link ? t.openChallenge.message(points, link) : t.openChallenge.messageOver(t.openChallenge.card.rank(index + 1, standings.length), points, gameUrl(host.challengeLinks !== undefined)),
    link,
    mine: { score: standing.score, rank: index + 1, of: standings.length, words: standing.words },
  }
}

const CARD_TINTS: readonly CardTint[] = ['red', 'blue', 'yellow', 'green', 'pink']

/**
 * A finished challenge as its recap reads, in the sharer's voice: every
 * standing, the trophies, and their words with what each paid.
 */
export function recapCardOf(t: Messages, detail: ChallengeDetail): RecapCard {
  const standings = settleChallenge(detail.players)
  const byId = new Map(detail.players.map((player) => [player.playerId, player]))
  const card = t.openChallenge.card
  const nameOf = (id: string) => {
    const player = byId.get(id)
    if (!player) return ''
    if (player.me) return player.anonymous ? card.me : player.name
    return player.anonymous ? t.openChallenge.anonymous : player.name
  }
  const winner = standings[0]
  const mine = standings.find((standing) => byId.get(standing.playerId)?.me)
  return {
    appName: t.appName,
    title: detail.name ?? (detail.owned ? card.myChallenge : t.challenge.by(detail.ownerName)),
    categories: detail.categoryIds.map((id) => categoryText(t, id).label),
    lead: !winner
      ? t.challenge.final
      : byId.get(winner.playerId)?.me
        ? card.iWon(formatNumber(t, winner.score))
        : card.won(nameOf(winner.playerId), formatNumber(t, winner.score)),
    standingsTitle: t.challenge.final,
    points: card.points,
    standings: standings.map((standing, index) => ({
      rank: index + 1,
      name: nameOf(standing.playerId),
      score: standing.score,
      me: byId.get(standing.playerId)?.me === true,
    })),
    trophiesTitle: t.challenge.trophiesTitle,
    trophies: awardTrophies(detail.players).map((trophy) => {
      const [name, line] = t.challenge.trophies[trophy.id]
      const tint = TROPHY_TINTS[trophy.id]
      return {
        name,
        who: nameOf(trophy.playerId),
        line: line(trophy.value, capitalized(trophy.word ?? '')),
        tint: (CARD_TINTS as readonly string[]).includes(tint) ? (tint as CardTint) : 'blue',
      }
    }),
    wordsTitle: card.myWords,
    words: (mine?.words ?? []).map((word) => ({
      letter: word.letter,
      display: capitalized(word.display),
      category: categoryText(t, word.categoryId).label,
      points: word.settled,
      tier: word.tier,
      note: word.sharedWith === 0 ? card.alone : card.shared(word.sharedWith),
    })),
    call: card.startCall,
    tagline: card.tagline,
  }
}

/**
 * « Share my challenge »: while it runs, an invitation to play it — its link,
 * with the card of the sharer's run when `picture` and they have played; once
 * over, the card of the result alone, calling whoever sees it to start a
 * challenge of their own.
 */
export async function shareChallengeLink(t: Messages, detail: ChallengeDetail, picture: boolean): Promise<ShareFeedback> {
  const message = await challengeMessage(t, detail)
  if (typeof message === 'string') return message
  const { text, mine } = message
  if (!mine) return send(text, null, t.openChallenge.shareChallenge)
  // Over, the whole recap goes: nothing is left to spoil.
  if (detail.finished) return send(text, () => drawRecapCard(recapCardOf(t, detail)), t.openChallenge.shareChallenge)
  const card = picture
    ? cardOf(
        t,
        mine.score,
        t.openChallenge.card.rank(mine.rank, mine.of),
        mine.words.map((word) => ({ tier: word.tier, approximate: word.approximate })),
        null,
        t.openChallenge.card.challengeCall,
      )
    : null
  return send(text, card, t.openChallenge.shareChallenge)
}

/** The link alone to the clipboard. */
export function copyText(text: string): Promise<ShareFeedback> {
  return copy(text)
}

const RARE: readonly RarityTier[] = ['rare', 'très rare']

/** A run of one's own, its card and a line inviting to beat it, with the game's page. */
export async function shareRunResult(t: Messages, run: Run, record: boolean): Promise<ShareFeedback> {
  const rarest = [...run.found]
    .filter((found) => !found.approximate && RARE.includes(found.tier))
    .sort((a, b) => RARE.indexOf(b.tier) - RARE.indexOf(a.tier) || b.points - a.points)[0]
  const card = cardOf(
    t,
    run.score,
    record ? t.openChallenge.card.record : t.openChallenge.card.words(run.found.length),
    run.found.map((found) => ({ tier: found.tier, approximate: found.approximate })),
    rarest ? t.openChallenge.card.rare(rarest.display) : null,
    t.openChallenge.card.call,
  )
  return send(t.openChallenge.messageRun(formatNumber(t, run.score), gameUrl(host.challengeLinks !== undefined)), card, t.openChallenge.shareResult)
}
