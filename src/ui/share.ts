import { createContext, useContext } from 'react'
import { settleChallenge } from '../domain/challenge'
import type { RarityTier } from '../domain/rarity'
import type { Run } from '../domain/run'
import { formatNumber, type Messages } from '../i18n'
import { shareChallenge, type ChallengeDetail } from '../lib/cloud'
import { shareImage, shareText, type ShareOutcome } from '../lib/native'
import { host } from '../platform'
import { challengeUrl } from '../state/challengeLink'
import { drawResultCard, type ResultCard } from './resultCard'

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

async function send(text: string, card: ResultCard | null, title: string): Promise<ShareFeedback> {
  if (host.challengeLinks) return copy(text)
  const png = card ? await drawResultCard(card) : null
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

/**
 * A challenge's link, with the sharer's own score when they have played and
 * the card of their run; the first share opens the challenge to the link.
 * `picture` false shares the link alone; a finished challenge, the result alone.
 */
export async function shareChallengeLink(t: Messages, detail: ChallengeDetail, picture: boolean): Promise<ShareFeedback> {
  // Once over, its link leads nowhere: the result goes alone.
  const code = detail.finished ? null : (detail.code ?? (await shareChallenge(detail.id)))
  if (!code && !detail.finished) return 'closed'
  const link = code ? linkOf(code, detail) : null
  if (code && !link) return 'failed'
  const standings = settleChallenge(detail.players)
  const index = standings.findIndex((standing) => detail.players.find((player) => player.me)?.playerId === standing.playerId)
  const mine = index >= 0 ? standings[index]! : null
  if (!mine) return link ? send(t.openChallenge.messageFresh(link), null, t.openChallenge.shareLink) : 'closed'
  const points = formatNumber(t, mine.score)
  const text = link ? t.openChallenge.message(points, link) : t.openChallenge.messageRun(points)
  const card = picture
    ? cardOf(
        t,
        mine.score,
        t.openChallenge.card.rank(index + 1, standings.length),
        mine.words.map((word) => ({ tier: word.tier, approximate: word.approximate })),
        null,
        t.openChallenge.card.challengeCall,
      )
    : null
  return send(text, card, t.openChallenge.shareResult)
}

const RARE: readonly RarityTier[] = ['rare', 'très rare']

/** A run of one's own, its card and a line inviting to beat it; no link to any challenge. */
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
  return send(t.openChallenge.messageRun(formatNumber(t, run.score)), card, t.openChallenge.shareResult)
}
