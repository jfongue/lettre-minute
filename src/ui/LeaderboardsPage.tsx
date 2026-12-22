import { createContext, use, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { hasPlayers } from '../domain/boards'
import { completeLeaderboard, myPlace, OPEN_STATS, periodStillCurrent, PERIODS, STATS, type Leaderboard, type PeriodId, type PlacedRow, type StatId } from '../domain/leaderboards'
import { inWeeklyHall, metricOf, raceTime, weekOf, weeklyMode, weeklySpecialty, type WeeklyMetric } from '../domain/weekly'
import { formatNumber, useT, type Messages } from '../i18n'
import { fetchLeaderboard, fetchWeeklyBoard, fetchWeeklyWinners, type WeeklyBoardRow, type WeeklyWinnerRow } from '../lib/cloud'
import { Avatar } from './Avatar'
import { BoardSwitch, type BoardFamily } from './BoardSwitch'
import { Shape } from './bauhaus'
import { onTint, type ShapeKind, type Tint } from './motifs'
import { PlayerName, SpyPeriodContext } from './PlayerSheet'
import { RankBadge } from './League'
import { useDuelBadges, type BadgeLoader } from './useDuelBadges'
import { ModeName } from './WeeklyParts'
import type { DuelRatingInfo } from '../lib/cloud'
import { loadLeaderboardMemory, saveLeaderboardMemory } from '../state/storage'


const LOOKS: Record<StatId, { kind: ShapeKind; tint: Tint }> = {
  best: { kind: 'star', tint: 'yellow' },
  points: { kind: 'circle', tint: 'red' },
  runs: { kind: 'bars', tint: 'blue' },
  words: { kind: 'steps', tint: 'green' },
  discoveries: { kind: 'sun', tint: 'pink' },
  combo: { kind: 'zigzag', tint: 'red' },
  added: { kind: 'cross', tint: 'blue' },
  moderation: { kind: 'lens', tint: 'green' },
}

/** Undefined while it is asked for, null when the server did not answer. */
type Loaded = Leaderboard | null | undefined

/** Les deux familles de la page : les mesures des parties, puis le défi du moment. */
type FamilyId = BoardFamily
/** Le défi se lit par volet, pas par période : la semaine en cours, ou le total. */
const WEEK_PANES = ['current', 'total'] as const
type WeekPane = (typeof WEEK_PANES)[number]

/** `lang` keeps the runs played in one language, null every run. */
export type LoadLeaderboard = (stat: StatId, period: PeriodId, lang: string | null) => Promise<Leaderboard | null>

/** A server that does not answer leaves the last board read for that period, never an earlier period's. */
async function loadFromServer(stat: StatId, period: PeriodId, lang: string | null): Promise<Leaderboard | null> {
  const key = lang ? `${stat}:${period}:${lang}` : `${stat}:${period}`
  const board = await fetchLeaderboard(stat, period, lang)
  if (board) {
    const complete = completeLeaderboard(stat, period, board)
    saveLeaderboardMemory(key, complete, Date.now())
    return complete
  }
  const kept = loadLeaderboardMemory(key)
  return kept && periodStillCurrent(period, kept.at, Date.now()) ? kept.board : null
}

interface LeaderboardsPageProps {
  /** An anonymous player reads the boards but stands on none of them. */
  named: boolean
  /**
   * A guest of a host without anonymous accounts (CrazyGames): their own line,
   * « Moi », counted on the device, and the host's sign-in rather than an account to create.
   */
  guest?: boolean
  /** The host's own sign-in prompt, offered to a guest. */
  onSignIn?(): void
  /** Le joueur juge des mots : il voit en plus le classement des sessions de modération. */
  moderator?: boolean
  /** Le tiroir tient la famille : son commutateur est sur la ligne du titre. */
  family?: FamilyId
  onFamily?(next: FamilyId): void
  /** The debug board passes its own made-up boards. */
  load?: LoadLeaderboard
  loadWinners?: typeof fetchWeeklyWinners
  /** Et ses rangs de duel inventés. */
  badges?: BadgeLoader
}

/** Qui charge les rangs de duel des noms montrés : le serveur, ou la planche. */
const BadgeLoaderContext = createContext<BadgeLoader | undefined>(undefined)
/** Les rangs connus des noms du tableau en vue. */
const BadgesContext = createContext<ReadonlyMap<string, DuelRatingInfo>>(new Map())

/** Les rangs de duel des noms d'un tableau, pour que chaque ligne pose le sien. */
function WithBadges({ names, children }: { names: readonly string[]; children: ReactNode }) {
  const badges = useDuelBadges(names, use(BadgeLoaderContext))
  return <BadgesContext value={badges}>{children}</BadgesContext>
}

/**
 * « Ma place » : le tableau descend jusqu'à ma ligne et la fait briller, qu'elle
 * soit dans la liste ou posée sous elle.
 */
function MeJump({ place }: { place: number }) {
  const t = useT()
  const jump = (event: MouseEvent<HTMLButtonElement>) => {
    const panel = event.currentTarget.parentElement
    const line = panel?.querySelector<HTMLElement>('.standing--me, .leaderboard-step--me')
    if (!line) return
    line.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' })
    line.classList.remove('standing--flash')
    void line.offsetWidth
    line.classList.add('standing--flash')
  }
  return (
    <button type="button" className="board-me-jump" onClick={jump}>
      <span aria-hidden="true">↓</span> {t.ranked.myPlace(t.boards.ordinal(place))}
    </button>
  )
}

/**
 * Seven measures, one page each on a snapping horizontal track as on the
 * home screen: the swipe is the browser's own. Each board is asked for when
 * it is reached, with its neighbours, and kept for the page's life.
 */
export function LeaderboardsPage({
  named,
  guest = false,
  onSignIn,
  moderator = false,
  family: familyProp,
  onFamily,
  load = loadFromServer,
  loadWinners = fetchWeeklyWinners,
  badges,
}: LeaderboardsPageProps) {
  const t = useT()
  // Les sessions de modération ne se montrent qu'à qui juge : la piste en porte
  // une de moins pour tout le monde.
  const stats: readonly StatId[] = moderator ? STATS : OPEN_STATS
  // Le défi se range par langue et par semaine : l'interface donne les deux.
  const lang = t.tag.split('-')[0]!
  const weekId = weekOf(Date.now()).weekId
  const weekMetric = metricOf(weeklyMode(weekId))
  const [period, setPeriod] = useState<PeriodId>('day')
  const [inLang, setInLang] = useState(false)
  const [active, setActive] = useState(0)
  // Nobody but the house player on the day's first board read: the page turns
  // to the week, once, unless the player has picked a period already.
  const periodPicked = useRef(false)
  const [ownFamily, setOwnFamily] = useState<FamilyId>('runs')
  // Le commutateur vit sur la ligne du titre, dans le tiroir : la page suit ce
  // qu'on lui donne, et décide seule ailleurs (planche debug).
  const family = familyProp ?? ownFamily
  const setFamily = onFamily ?? setOwnFamily
  const [pane, setPane] = useState<WeekPane>('current')
  const [boards, setBoards] = useState<Record<string, Loaded>>({})
  // Un verdict de modération n'a pas de langue : son tableau reste celui de tous.
  const langOf = (stat: StatId | undefined) => (inLang && stat !== 'moderation' ? lang : null)
  const keyOf = (stat: StatId | undefined, of: PeriodId) => `${stat}:${of}:${langOf(stat) ?? ''}`
  const firstDay = boards[keyOf(stats[active], 'day')]
  const [week, setWeek] = useState<WeeklyBoardRow[] | null | undefined>(undefined)
  const [winners, setWinners] = useState<WeeklyWinnerRow[] | null | undefined>(undefined)
  const track = useRef<HTMLDivElement>(null)
  const chips = useRef<HTMLDivElement>(null)
  const asked = useRef(new Set<string>())
  const askedWeek = useRef(new Set<WeekPane>())
  // The track is as tall as the board in view: a board of fifty would
  // otherwise leave a short one floating over a long blank.
  const [height, setHeight] = useState<number | undefined>(undefined)
  useLayoutEffect(() => {
    const panel = track.current?.children[active] as HTMLElement | undefined
    if (!panel) return
    const observer = new ResizeObserver(() => setHeight(panel.offsetHeight))
    observer.observe(panel)
    return () => observer.disconnect()
    // La piste des parties est remontée au retour du défi : on la remesure.
  }, [active, family])

  useEffect(() => {
    if (periodPicked.current || period !== 'day' || !firstDay) return
    periodPicked.current = true
    if (!hasPlayers(firstDay.rows)) setPeriod('week')
  }, [firstDay, period])

  const ask = (stat: StatId, force = false) => {
    const key = keyOf(stat, period)
    if (asked.current.has(key) && !force) return
    asked.current.add(key)
    setBoards((now) => ({ ...now, [key]: undefined }))
    load(stat, period, langOf(stat)).then((board) => setBoards((now) => ({ ...now, [key]: board })))
  }

  // Le défi se lit par volets et se garde pour la vie de la page, comme les autres.
  const askWeek = (view: WeekPane, force = false) => {
    if (askedWeek.current.has(view) && !force) return
    askedWeek.current.add(view)
    if (view === 'current') {
      setWeek(undefined)
      fetchWeeklyBoard(weekId, lang).then(setWeek)
    } else {
      setWinners(undefined)
      loadWinners(lang).then(setWinners)
    }
  }

  // Kept for the page's life, but not across a sign-in made from the page
  // itself: the guest's boards would stay, their « Moi » line with them,
  // until the player left the page. Declared before the effects that ask.
  useEffect(() => {
    asked.current.clear()
    askedWeek.current.clear()
  }, [named, guest])

  useEffect(() => {
    if (family === 'weekly') askWeek(pane)
    // `askWeek` lit la langue et la semaine, toutes deux dans les dépendances.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [family, pane, lang, weekId, named, guest])

  useEffect(() => {
    for (const index of [active, active + 1, active - 1]) {
      const stat = stats[index]
      if (stat) ask(stat)
    }
    // `ask` reads the period, the language and `load`, all among the dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, period, inLang, lang, load, moderator, named, guest])

  useEffect(() => {
    // Not `scrollIntoView`, which would also slide the drawer around it.
    const row = chips.current
    const chip = row?.children[active] as HTMLElement | undefined
    if (row && chip) row.scrollTo({ left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' })
  }, [active, family])

  const show = (index: number) => {
    const element = track.current
    if (element) element.scrollTo({ left: index * element.clientWidth, behavior: 'smooth' })
  }

  // La piste des parties est recréée au retour du défi : elle se remet sur la
  // mesure en vue, sans glisser, sinon elle rouvrirait sur la première.
  useEffect(() => {
    const element = track.current
    if (element) element.scrollLeft = active * element.clientWidth
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [family])

  return (
    <BadgeLoaderContext value={badges}>
    <div className="leaderboards" data-no-swipe>
      {!familyProp && <BoardSwitch family={family} onFamily={setFamily} />}
      {guest ? (
        <div className="leaderboards-guest">
          <p className="note">{t.leaderboards.guest}</p>
          {onSignIn && (
            <button type="button" className="btn btn--quiet" onClick={onSignIn}>
              {t.leaderboards.signIn}
            </button>
          )}
        </div>
      ) : (
        !named && <p className="note">{t.leaderboards.anonymous}</p>
      )}

      {family === 'runs' ? (
        <div className="board-swap" key="runs">
          <div className="layer-tabs leaderboards-periods" role="tablist">
            {PERIODS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={period === id}
                className={`layer-tab${period === id ? ' layer-tab--on' : ''}`}
                onClick={() => {
                  periodPicked.current = true
                  setPeriod(id)
                }}
              >
                {t.leaderboards.periods[id]}
              </button>
            ))}
          </div>

          <div className="layer-tabs leaderboards-periods leaderboards-scope" role="tablist" aria-label={t.leaderboards.scope.title}>
            {[false, true].map((one) => (
              <button
                key={String(one)}
                type="button"
                role="tab"
                aria-selected={(langOf(stats[active]) !== null) === one}
                aria-label={one ? t.leaderboards.scope.mine : undefined}
                className={`layer-tab${(langOf(stats[active]) !== null) === one ? ' layer-tab--on' : ''}`}
                disabled={one && stats[active] === 'moderation'}
                onClick={() => setInLang(one)}
              >
                {one ? lang.toUpperCase() : t.leaderboards.scope.all}
              </button>
            ))}
          </div>

          <div className="leaderboards-chips" ref={chips}>
            {stats.map((stat, index) => {
              const look = LOOKS[stat]
              const on = index === active
              return (
                <button
                  key={stat}
                  type="button"
                  className={`leaderboards-chip${on ? ' leaderboards-chip--on' : ''}`}
                  style={on ? ({ background: `var(--${look.tint})`, color: `var(--${onTint(look.tint)})` } as CSSProperties) : undefined}
                  aria-pressed={on}
                  onClick={() => show(index)}
                >
                  <span className="leaderboards-chip-art" style={{ color: on ? 'currentColor' : `var(--${look.tint})` }}>
                    <Shape kind={look.kind} tint={on ? onTint(look.tint) : look.tint} />
                  </span>
                  {t.leaderboards.stats[stat].label}
                </button>
              )
            })}
          </div>

          <div
            className="board-track leaderboards-track"
            ref={track}
            style={{ height }}
            onScroll={(event) => {
              const element = event.currentTarget
              setActive(Math.min(stats.length - 1, Math.max(0, Math.round(element.scrollLeft / element.clientWidth))))
            }}
          >
            {stats.map((stat) => (
              <section className="board leaderboard" key={stat} aria-label={t.leaderboards.stats[stat].label}>
                <p className="note leaderboard-caption">{t.leaderboards.stats[stat].caption}</p>
                <BoardBody stat={stat} period={period} board={boards[keyOf(stat, period)]} spy={langOf(stat) === null} named={named || guest} onRetry={() => ask(stat, true)} />
              </section>
            ))}
          </div>
        </div>
      ) : (
        <div className="board-swap" key="weekly">
          <div className="layer-tabs leaderboards-periods" role="tablist">
            {WEEK_PANES.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={pane === id}
                className={`layer-tab${pane === id ? ' layer-tab--on' : ''}`}
                onClick={() => setPane(id)}
              >
                {id === 'current' ? t.leaderboards.weekly.current : t.leaderboards.weekly.total}
              </button>
            ))}
          </div>

          <section
            className="board leaderboard"
            aria-label={pane === 'current' ? t.leaderboards.weekly.current : t.leaderboards.weekly.total}
          >
            {pane === 'current' && <p className="note leaderboard-caption">{t.leaderboards.weekly.currentCaption}</p>}
            {pane === 'current' ? (
              <WeeklyBoardBody board={week} metric={weekMetric} onRetry={() => askWeek('current', true)} />
            ) : (
              <WinnersBody rows={winners} onRetry={() => askWeek('total', true)} />
            )}
          </section>
        </div>
      )}
    </div>
    </BadgeLoaderContext>
  )
}

function BoardBody({
  stat,
  period,
  board,
  named,
  spy,
  onRetry,
}: {
  stat: StatId
  period: PeriodId
  board: Loaded
  /** Le serveur ne montre que la meilleure partie toutes langues : un tableau d'une langue n'en propose pas. */
  spy: boolean
  /** The player has a line of their own on the board, or is told they have none yet. */
  named: boolean
  onRetry(): void
}) {
  const t = useT()
  if (board === undefined) return <p className="note board-empty">…</p>
  if (board === null)
    return (
      <div className="board-empty stack">
        <p className="note">{t.leaderboards.offline}</p>
        <button type="button" className="btn btn--quiet" onClick={onRetry}>
          {t.leaderboards.retry}
        </button>
      </div>
    )
  if (board.rows.length === 0) return <p className="note board-empty">{t.leaderboards.empty[period]}</p>

  const me = myPlace(board)
  const unit = t.leaderboards.stats[stat].unit
  const names = [...board.rows, ...(board.me ? [board.me] : [])].map((row) => row.name)
  return (
    <SpyPeriodContext value={spy && stat === 'best' ? period : null}>
      <WithBadges names={names}>
        <Ranking rows={board.rows} place={named && me ? me.place : 0} unit={unit} />

        {named && (
          <div className={`leaderboard-me${me && !board.me ? ' leaderboard-me--listed' : ''}`}>
            {me ? (
              board.me ? (
                <Line row={board.me} unit={unit} />
              ) : (
                <p className="note">
                  {t.leaderboards.you} · <strong>{t.boards.ordinal(me.place)}</strong>
                </p>
              )
            ) : (
              <p className="note">{t.leaderboards.absent}</p>
            )}
          </div>
        )}
      </WithBadges>
    </SpyPeriodContext>
  )
}

/** Le top d'un tableau : au-delà de la dixième place, la suite va à côté. */
const TOP = 10

/**
 * Les lignes d'un tableau. Sur un cadre large, le podium puis le reste du top
 * sous lui, autant que la hauteur en laisse, et la suite à côté, qui défile ;
 * ailleurs la case du top n'est pas affichée, ne mesure rien, et la liste suit
 * le podium d'un seul tenant.
 */
function Ranking({
  rows,
  place,
  unit,
  format,
}: {
  rows: readonly PlacedRow[]
  /** La place du joueur, 0 quand il n'a pas de ligne ici. */
  place: number
  unit(count: number): string
  format?(value: number): string
}) {
  const t = useT()
  const top = useRef<HTMLDivElement>(null)
  const [fits, setFits] = useState(0)
  useLayoutEffect(() => {
    const box = top.current
    if (!box) return
    const measure = () => {
      const line = box.parentElement?.querySelector<HTMLElement>('.standing')?.offsetHeight
      setFits(line ? Math.min(TOP - 3, Math.floor(box.clientHeight / line)) : 0)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [])
  const near = rows.slice(3, 3 + fits)
  const far = rows.slice(3 + fits)
  const mine = rows.findIndex((row) => row.mine)
  const lines = (some: readonly PlacedRow[]) => some.map((row, index) => <Line key={`${row.name}-${index}`} row={row} unit={unit} format={format} />)
  return (
    <>
      {place > 3 && !(mine >= 0 && mine < 3 + fits) ? <MeJump place={place} /> : null}
      <ol className="podium leaderboard-podium">
        {rows.slice(0, 3).map((row, index) => (
          <li key={`${row.name}-${index}`} className={`podium-step podium-step--${index + 1}${row.mine ? ' leaderboard-step--me' : ''}`}>
            <Avatar choice={row.avatar} size="sm" />
            <span className="podium-rank">{row.place}</span>
            <span className={`podium-word${podiumNameClass(row.name)}`} title={row.name}>
              <Name row={row} />
            </span>
            <BadgeSlot name={row.name} />
            <span className="note">
              {format ? format(row.value) : formatNumber(t, row.value)} {unit(row.value)}
            </span>
          </li>
        ))}
      </ol>
      <div className="standings leaderboard-top" ref={top}>
        {lines(near)}
      </div>
      {far.length > 0 && <div className="standings">{lines(far)}</div>}
    </>
  )
}

/** Le nombre d'une valeur du défi : le temps d'une course, un tiret sans arrivée. */
function weeklyNumber(t: Messages, value: number, metric: WeeklyMetric): string {
  if (metric !== 'race') return formatNumber(t, value)
  const time = raceTime(value)
  return time === null ? '—' : time.toLocaleString(t.tag, { maximumFractionDigits: 1 })
}

/**
 * Le défi de la semaine en cours : le classement que `weekly_board` rend, avec
 * la carte du podium et la ligne du joueur, comme les autres tableaux. Sa
 * métrique est celle de la semaine : des points, ou des secondes tenues.
 */
function WeeklyBoardBody({
  board,
  metric,
  onRetry,
}: {
  board: WeeklyBoardRow[] | null | undefined
  metric: WeeklyMetric
  onRetry(): void
}) {
  const t = useT()
  if (board === undefined) return <p className="note board-empty">…</p>
  if (board === null)
    return (
      <div className="board-empty stack">
        <p className="note">{t.leaderboards.weekly.offline}</p>
        <button type="button" className="btn btn--quiet" onClick={onRetry}>
          {t.leaderboards.retry}
        </button>
      </div>
    )
  if (board.length === 0) return <p className="note board-empty">{t.leaderboards.empty.week}</p>

  const unit = metric === 'score' ? t.leaderboards.weekly.score : t.leaderboards.weekly.survival
  const format = (value: number) => weeklyNumber(t, value, metric)
  const rows: PlacedRow[] = board.map((row) => ({ place: row.rank, name: row.name, avatar: row.avatar, value: row.value, mine: row.me }))
  const mine = rows.find((row) => row.mine)
  return (
    <WithBadges names={rows.map((row) => row.name)}>
      <Ranking rows={rows} place={mine?.place ?? 0} unit={() => unit} format={format} />
    </WithBadges>
  )
}

/**
 * Le défi passé : le gagnant de chaque semaine close, la plus récente d'abord.
 * La colonne de gauche est le numéro du défi, celle de droite le mode
 * qu'on y jouait — un score n'a de sens qu'à côté des autres de son défi.
 */
function WinnersBody({ rows: all, onRetry }: { rows: WeeklyWinnerRow[] | null | undefined; onRetry(): void }) {
  const t = useT()
  const rows = all?.filter((row) => inWeeklyHall(row.weekId))
  if (rows === undefined) return <p className="note board-empty">…</p>
  if (rows === null)
    return (
      <div className="board-empty stack">
        <p className="note">{t.leaderboards.weekly.offline}</p>
        <button type="button" className="btn btn--quiet" onClick={onRetry}>
          {t.leaderboards.retry}
        </button>
      </div>
    )
  if (rows.length === 0) return <p className="note board-empty">{t.leaderboards.weekly.empty}</p>

  return (
    <WithBadges names={rows.map((row) => row.name)}>
      <WinnersList rows={rows} />
    </WithBadges>
  )
}

function WinnersList({ rows }: { rows: WeeklyWinnerRow[] }) {
  const t = useT()
  const ranked = use(BadgesContext).size > 0
  return (
    <div className="standings">
      {rows.map((row, index) => {
        // Le plus ancien défi montré est le n° 1 : une semaine prolongée ou tue
        // ne laisse pas de trou dans la suite.
        const week = rows.length - index
        return (
          <div className={`standing${ranked ? ' standing--ranked' : ''}`} key={row.weekId}>
            <span className="rank" title={t.leaderboards.weekly.week(week)}>
              {week}
            </span>
            <Avatar choice={row.avatar} size="sm" />
            <span className="name" title={row.name}>
              <Name row={row} />
            </span>
            <BadgeSlot name={row.name} />
            <span className="points">
              <ModeName t={t} mode={weeklyMode(row.weekId)} specialty={weeklySpecialty(row.weekId)} />
            </span>
          </div>
        )
      })}
    </div>
  )
}

/**
 * The podium's three columns are narrow: the longest names step down one size or
 * two so they still read whole, and `.podium-word` ellipsises whatever is left.
 */
function podiumNameClass(name: string): string {
  if (name.length > 16) return ' podium-word--smaller'
  return name.length > 10 ? ' podium-word--small' : ''
}

function Name({ row }: { row: { name: string; avatar: PlacedRow['avatar']; mine?: boolean } }) {
  return row.mine ? (
    <>{row.name}</>
  ) : (
    <PlayerName name={row.name} avatar={row.avatar}>
      {row.name}
    </PlayerName>
  )
}

/**
 * Le rang de duel d'un nom, dans une case à lui : la case existe sur chaque
 * ligne dès qu'un nom du tableau a un rang, vide pour qui n'en a pas, pour que
 * noms et valeurs restent alignés d'une ligne à l'autre.
 */
function BadgeSlot({ name }: { name: string }) {
  const badges = use(BadgesContext)
  if (badges.size === 0) return null
  const badge = badges.get(name)
  return <span className="standing-badge">{badge ? <RankBadge rating={badge.rating} games={badge.games} rank={badge.masterRank} /> : null}</span>
}

function Line({ row, unit, format }: { row: PlacedRow; unit(count: number): string; format?(value: number): string }) {
  const t = useT()
  const ranked = use(BadgesContext).size > 0
  return (
    <div className={`standing${row.mine ? ' standing--me' : ''}${ranked ? ' standing--ranked' : ''}`}>
      <span className="rank">{row.place}</span>
      <Avatar choice={row.avatar} size="sm" />
      <span className="name" title={row.name}>
        <Name row={row} />
      </span>
      <BadgeSlot name={row.name} />
      <span className="points">
        {format ? format(row.value) : formatNumber(t, row.value)} <small>{unit(row.value)}</small>
      </span>
    </div>
  )
}
