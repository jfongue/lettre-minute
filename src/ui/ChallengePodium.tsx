import { settleChallenge } from '../domain/challenge'
import { formatNumber, useT, type Messages } from '../i18n'
import type { ChallengeDetail } from '../lib/cloud'
import type { AvatarChoice } from '../domain/avatar'
import { Avatar } from './Avatar'

export interface PodiumRow {
  key: string
  /** Null for a seat whose run is under way. */
  rank: number | null
  name: string
  score: number | null
  avatar?: AvatarChoice
}

/** The podium an invitation shows above its buttons. */
export const PODIUM_ROWS = 3

/**
 * The top of a challenge's standings, in the board's own hand, for the
 * pop-ups that announce it: a line on top, the leaders, whoever is playing.
 */
export function ChallengePodium({ eyebrow, title, rows, more = 0 }: { eyebrow: string; title: string; rows: readonly PodiumRow[]; more?: number }) {
  const t = useT()
  return (
    <div className="challenge-podium">
      <p className="eyebrow">
        <span className="live-dot" aria-hidden="true" />
        {eyebrow}
      </p>
      <p className="challenge-podium-title">{title}</p>
      {rows.length > 0 && (
        <div className="standings">
          {rows.map((row) => (
            <div key={row.key} className={`standing${row.rank === 1 ? ' standing--leader' : ''}${row.rank === null ? ' standing--waiting' : ''}`}>
              <span className="rank">{row.rank ?? '–'}</span>
              {row.avatar ? <Avatar choice={row.avatar} size="sm" /> : <span />}
              <span className="name">{row.name}</span>
              {row.score === null ? (
                <span className="challenge-seat-state challenge-seat-state--playing">
                  <span className="live-dot" aria-hidden="true" />
                  {t.openChallenge.lobby.playing}
                </span>
              ) : (
                <span className="points">{formatNumber(t, row.score)}</span>
              )}
            </div>
          ))}
        </div>
      )}
      {more > 0 && <p className="note">{t.openChallenge.lobby.moreWaiting(more)}</p>}
    </div>
  )
}

/** A challenge read in full: its leaders, then whoever is playing it right now. */
export function podiumOf(t: Messages, detail: ChallengeDetail): { title: string; rows: PodiumRow[]; more: number } {
  const byId = new Map(detail.players.map((player) => [player.playerId, player]))
  const nameOf = (id: string) => {
    const player = byId.get(id)
    return player?.me ? t.challenge.you : player?.anonymous ? t.openChallenge.anonymous : (player?.name ?? '')
  }
  const standings = settleChallenge(detail.players)
  const leader = standings[0]
  const title = leader ? t.openChallenge.lobby.leads(nameOf(leader.playerId), formatNumber(t, leader.score)) : t.openChallenge.lobby.nobody
  const top = standings.slice(0, PODIUM_ROWS).map((standing, index) => ({
    key: standing.playerId,
    rank: index + 1,
    name: nameOf(standing.playerId),
    score: standing.score,
    avatar: byId.get(standing.playerId)?.avatar,
  }))
  const playing = detail.players
    .filter((player) => player.playing && player.playedAt === null)
    .map((player) => ({ key: player.playerId, rank: null, name: nameOf(player.playerId), score: null, avatar: player.avatar }))
  return { title, rows: [...top, ...playing.slice(0, 2)], more: Math.max(0, standings.length - PODIUM_ROWS) }
}
