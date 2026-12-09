import { useEffect, useMemo, useState } from 'react'
import { useT } from '../i18n'
import { fetchRankedHistory, type RankedGame } from '../lib/cloud'
import { Avatar } from './Avatar'
import { PoolDuelRow } from './PoolResult'

/** ▲, ▼ ou = : le sens où une partie a fait bouger l'Elo, jamais sa valeur. */
function Trend({ before, after }: { before: number; after: number }) {
  const sign = after > before ? 'up' : after < before ? 'down' : 'flat'
  return (
    <span className={`ranked-history__trend ranked-history__trend--${sign}`} aria-hidden="true">
      {sign === 'up' ? '▲' : sign === 'down' ? '▼' : '='}
    </span>
  )
}

/**
 * Mes dernières parties classées, la plus récente en haut, rangées par jour :
 * un duel en direct dit ma place et mes adversaires, un duel en différé nos
 * scores et s'ouvre sur les mots de l'autre, une grille pas encore jouée par
 * un autre attend. Le sens où chaque partie a poussé le rang, jamais l'Elo.
 */
export function RankedHistory({
  load = fetchRankedHistory,
  title,
  preview,
}: {
  load?: typeof fetchRankedHistory
  /** Shown above the games; with it, nothing at all while loading, failed or empty. */
  title?: string
  /** How many games show before « Voir plus »: the statistics page keeps it short. */
  preview?: number
}) {
  const t = useT()
  const [shown, setShown] = useState(preview ?? Infinity)
  const [games, setGames] = useState<RankedGame[] | null | 'loading'>('loading')
  const [take, setTake] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setGames('loading')
    void load(40).then((rows) => live && setGames(rows))
    return () => {
      live = false
    }
  }, [load, take])

  const day = useMemo(() => new Intl.DateTimeFormat(t.tag, { weekday: 'long', day: 'numeric', month: 'long' }), [t.tag])
  const hour = useMemo(() => new Intl.DateTimeFormat(t.tag, { hour: '2-digit', minute: '2-digit' }), [t.tag])

  // On the statistics page the section exists only once it has something to show.
  if (title && (games === 'loading' || !games || games.length === 0)) return null
  if (games === 'loading') return <p className="note">{t.ranked.historyLoading}</p>
  if (!games)
    return (
      <div className="duel-ladder__failed">
        <p className="note">{t.ranked.ladderFailed}</p>
        <button type="button" className="btn btn--quiet" onClick={() => setTake((n) => n + 1)}>
          {t.ranked.retry}
        </button>
      </div>
    )
  if (games.length === 0) return <p className="note">{t.ranked.historyEmpty}</p>

  const days: { label: string; games: RankedGame[] }[] = []
  for (const game of games.slice(0, shown)) {
    const label = day.format(new Date(game.at * 1000))
    const last = days.at(-1)
    if (last?.label === label) last.games.push(game)
    else days.push({ label, games: [game] })
  }

  return (
    <section className="stack ranked-history">
      {title && <p className="section-title">{title}</p>}
      {days.map((group) => (
        <section key={group.label} className="ranked-history__day">
          <p className="section-title">{group.label}</p>
          <ol className="pool-duels">
            {group.games.map((game) => {
              const time = hour.format(new Date(game.at * 1000))
              if (game.kind === 'pool') {
                return (
                  <PoolDuelRow
                    key={game.id}
                    pair={game}
                    open={open === game.id}
                    onToggle={() => setOpen(open === game.id ? null : game.id)}
                    extra={
                      <span className="ranked-history__meta">
                        <Trend before={game.before} after={game.after} /> {t.ranked.historyPool} · {time}
                      </span>
                    }
                  />
                )
              }
              if (game.kind === 'waiting') {
                return (
                  <li key={game.id} className={game.playing ? 'ranked-history__waiting ranked-history__waiting--live' : 'ranked-history__waiting'}>
                    <span className="note">{game.playing ? t.ranked.historyPlaying(game.score) : t.ranked.historyWaiting(game.score)}</span>
                    <span className="ranked-history__meta">{time}</span>
                  </li>
                )
              }
              const outcome = game.place === 1 ? 'win' : 'loss'
              return (
                <li key={game.id} className="pool-duel">
                  <div className={`pool-pair pool-pair--${outcome}`}>
                    <span className="ranked-history__avatars">
                      {game.opponents.slice(0, 3).map((one) => (
                        <Avatar key={one.player} choice={one.avatar} size="sm" />
                      ))}
                    </span>
                    <span className="pool-pair__name">
                      <b>{game.opponents.map((one) => one.name).join(', ')}</b>
                      <span className="ranked-history__meta">
                        <Trend before={game.before} after={game.after} /> {t.ranked.historyLive} · {time}
                      </span>
                    </span>
                    <span className="pool-pair__score">{t.ranked.historyPlace(game.place, game.players)}</span>
                    <span className="pool-pair__outcome">{outcome === 'win' ? t.ranked.poolWin : t.ranked.poolLoss}</span>
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
      {games.length > shown && (
        <button type="button" className="btn btn--quiet menu-start" onClick={() => setShown(Infinity)}>
          {t.stats.more}
        </button>
      )}
    </section>
  )
}
