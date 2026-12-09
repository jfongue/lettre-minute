import { useContext, useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  answersTo,
  awardTrophies,
  FOLD_ABOVE,
  friendStandings,
  foldStandings,
  nextReveal,
  tallyAnswers,
  UNIQUE_WORD_BONUS,
  mostSharedWords,
  settleChallenge,
  uniqueWords,
  waitingSeats,
  type SettledWord,
  type Standing,
  type TalliedWord,
} from '../domain/challenge'
import { capitalized } from '../domain/text'
import { categoryText, formatNumber, useT } from '../i18n'
import {
  fetchChallenge,
  markChallengeSeen,
  reactInChallenge,
  type ChallengeDetail,
  type ReactionEmoji,
} from '../lib/cloud'
import { clearPushes } from '../lib/native'
import { holdMusic, sound } from '../lib/sound'
import {
  challengeTitle,
  hideChallengeDetail,
  hoursLeft,
  markRecapRevealed,
  recapRevealed,
  rememberWinner,
  winnerOf,
} from '../state/challenges'
import { Avatar } from './Avatar'
import { Burst, LetterMark, Shape, TierTag } from './bauhaus'
import { ChallengeNotice } from './ChallengeHome'
import { ChallengeShare } from './ChallengeShare'
import { categoryMotif, onTint } from './motifs'
import { PlayerActionsContext, PlayerName } from './PlayerSheet'
import { Reactable, useRecapReactions, type RecapReactions } from './Reactions'
import { ScoreRace } from './ScoreRace'
import { ShareSoon } from './ShareSoon'
import { rememberSeenPlayers, seenPlayers } from '../state/challengeLink'
import { shareChallengeLink, useOpenChallenge, type ShareFeedback } from './share'
import { ShareCheer, useShareCheer } from './ShareCheer'
import { TROPHY_TINTS, TrophyIcon } from './TrophyIcon'
import { reducedMotion } from './useCountUp'
import { useFeature } from './features'

const playerOf = (detail: ChallengeDetail) => {
  const byId = new Map(detail.players.map((player) => [player.playerId, player]))
  return (id: string) => byId.get(id)
}

const MY_WORDS_ID = 'challenge-my-words'

const REVEAL_STEP_MS = 900
const REVEAL_DRUMROLL_MS = 1900
const CROWNED_RING_MS = 2500

/**
 * How many standings show, counted from the last: one more at each step — the
 * tail of a long list all at once (`nextReveal`) —, and a longer pause before
 * the winner. Whole at once when there is no suspense.
 */
function useReveal(count: number, suspense: boolean, onDone?: () => void): number {
  const [shown, setShown] = useState(() => (suspense && !reducedMotion() ? 0 : count))
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  })
  useEffect(() => {
    if (shown >= count) {
      done.current?.()
      return
    }
    const timer = setTimeout(() => setShown((current) => nextReveal(current, count)), shown === count - 1 ? REVEAL_DRUMROLL_MS : REVEAL_STEP_MS)
    return () => clearTimeout(timer)
  }, [shown, count])
  return Math.min(shown, count)
}

interface StandingsProps {
  detail: ChallengeDetail
  standings: readonly Standing[]
  /** Standings revealed so far, from the last; all of them when absent. */
  revealed?: number
  /** Confetti on the winner once the last veil lifts. */
  crown?: boolean
  /** Each standing rises into place as its veil lifts. */
  lift?: boolean
  /** Players who arrived since the player last read these standings. */
  fresh?: ReadonlySet<string>
}

const NO_FRIENDS: ReadonlySet<string> = new Set()

/** The player's friends, asked only when a list is long enough to fold them away. */
function useFriendIds(asked: boolean): ReadonlySet<string> {
  const actions = useContext(PlayerActionsContext)
  const friends = useFeature('friends')
  const [ids, setIds] = useState(NO_FRIENDS)
  useEffect(() => {
    if (!asked || !friends || !actions.friendIds) return
    let live = true
    actions.friendIds().then(
      (found) => live && setIds(found),
      () => {},
    )
    return () => {
      live = false
    }
  }, [asked, friends, actions])
  return ids
}

function Standings({ detail, standings, revealed = standings.length, crown = false, lift = false, fresh }: StandingsProps) {
  const t = useT()
  const { onSignIn } = useOpenChallenge()
  const [unfolded, setUnfolded] = useState(false)
  const friendIds = useFriendIds(standings.length > FOLD_ABOVE)
  const player = playerOf(detail)
  const veiled = standings.length - revealed
  const mine = standings.findIndex((standing) => player(standing.playerId)?.me)
  const rows = unfolded
    ? standings.map((_, index) => ({ kind: 'row' as const, index }))
    : foldStandings(standings.length, mine, friendStandings(standings, friendIds))
  const toMyWords = () => document.getElementById(MY_WORDS_ID)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return (
    <div className="standings">
      {veiled === 1 && standings.length > 1 && <p className="standings-drumroll">{t.challenge.drumroll}</p>}
      {rows.map((row, at) => {
        if (row.kind === 'gap') {
          return (
            <button key={`gap-${at}`} type="button" className="standing-gap" onClick={() => setUnfolded(true)}>
              {t.openChallenge.hidden(row.hidden)}
            </button>
          )
        }
        const index = row.index
        const standing = standings[index]!
        const who = player(standing.playerId)
        const hidden = index < veiled
        const anonymous = who?.anonymous === true
        return (
          <div
            key={standing.playerId}
            className={`standing${index === 0 ? ' standing--leader' : ''}${who?.me ? ' standing--me' : ''}${fresh?.has(standing.playerId) && !hidden ? ' standing--fresh' : ''}${hidden ? ' standing--veiled' : lift ? ' standing--lifted' : ''}`}
            aria-hidden={hidden || undefined}
          >
            {index === 0 && crown && veiled === 0 && <Burst />}
            <span className="rank">{index + 1}</span>
            {who && <Avatar choice={who.avatar} size="sm" />}
            <span className="name challenge-standing-name">
              {who && !who.me ? (
                anonymous ? (
                  t.openChallenge.anonymous
                ) : (
                  <PlayerName name={who.name} avatar={who.avatar}>
                    {who.name}
                  </PlayerName>
                )
              ) : standing.words.length > 0 ? (
                <button type="button" className="standing-me-link" onClick={toMyWords}>
                  {anonymous ? t.openChallenge.you : t.challenge.you}
                </button>
              ) : (
                t.challenge.you
              )}
              {who?.me && anonymous && onSignIn && (
                <button type="button" className="standing-sign-in" onClick={onSignIn}>
                  {t.openChallenge.signIn}
                </button>
              )}
              {fresh?.has(standing.playerId) && !hidden && <span className="tag standing-fresh">{t.openChallenge.fresh}</span>}
              {standing.raw !== standing.score && (
                <span className="note">{t.challenge.raw(formatNumber(t, standing.raw))}</span>
              )}
            </span>
            <span className="points">{formatNumber(t, standing.score)}</span>
          </div>
        )
      })}
      {unfolded && standings.length > FOLD_ABOVE && (
        <button type="button" className="standing-gap" onClick={() => setUnfolded(false)}>
          {t.openChallenge.showLess}
        </button>
      )}
    </div>
  )
}

/** What the others put on the same letter and category, unfolded under one of the player's words. */
function Answers({ detail, word }: { detail: ChallengeDetail; word: SettledWord }) {
  const t = useT()
  const player = playerOf(detail)
  const others = answersTo(detail.players, word).filter((answer) => !player(answer.playerId)?.me)
  // Past a handful of players, one line per word: « Brésil ×12 » reads where twelve lines would not.
  if (others.length > 6) {
    const { words, silent } = tallyAnswers(others)
    return (
      <ul className="challenge-answers challenge-answers--tally">
        {words.map((found) => (
          <li key={found.key} className={`challenge-answer-word${found.key === word.key ? ' challenge-answer-word--same' : ''}`}>
            {found.approximate && <span className="note">≈ </span>}
            {capitalized(found.display)}
            <span className="note"> {t.openChallenge.tally(found.players.length)}</span>
          </li>
        ))}
        {silent > 0 && <li className="note">{t.openChallenge.silent(silent)}</li>}
      </ul>
    )
  }
  return (
    <ul className="challenge-answers">
      {others.map((answer) => {
        const who = player(answer.playerId)
        return (
          <li key={answer.playerId} className="challenge-answer">
            {who && <Avatar choice={who.avatar} size="sm" />}
            <span className="challenge-answer-name">{who?.anonymous ? t.openChallenge.anonymous : who?.name}</span>
            <span className="challenge-answer-words">
              {answer.words.length === 0 ? (
                <span className="note">{t.challenge.nothing}</span>
              ) : (
                answer.words.map((found) => (
                  <span
                    key={found.key}
                    className={`challenge-answer-word${found.key === word.key ? ' challenge-answer-word--same' : ''}`}
                  >
                    {found.approximate && <span className="note">≈ </span>}
                    {capitalized(found.display)}
                  </span>
                ))
              )}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function MyWords({ detail, standing }: { detail: ChallengeDetail; standing: Standing }) {
  const t = useT()
  const [open, setOpen] = useState<string | null>(null)
  const rivals = detail.players.some((player) => !player.me && player.playedAt !== null)
  return (
    <section className="stack" id={MY_WORDS_ID}>
      <p className="section-title">{t.challenge.yourWords}</p>
      {standing.words.length === 0 ? (
        <p className="note">{t.over.empty}</p>
      ) : (
        <>
          {rivals && <p className="note">{t.challenge.yourWordsHint}</p>}
          <ol className="reveal-words">
            {standing.words.map((word) => {
              const id = `${word.categoryId}:${word.key}`
              const unfolded = open === id
              return (
                <li key={id} className="challenge-word-item">
                  <button
                    type="button"
                    className="reveal-word challenge-word"
                    disabled={!rivals}
                    aria-expanded={rivals ? unfolded : undefined}
                    onClick={() => setOpen(unfolded ? null : id)}
                  >
                    <LetterMark letter={word.letter} motif={categoryMotif(word.categoryId)} size="sm" />
                    <span className="reveal-word-text">
                      {word.approximate && <span className="note">≈ </span>}
                      {capitalized(word.display)}
                      <span className="reveal-word-category">{categoryText(t, word.categoryId).label}</span>
                    </span>
                    <span className={`tag ${word.sharedWith > 0 ? 'tag--plain' : 'challenge-alone'}`}>
                      {word.sharedWith > 0 ? t.challenge.shared(word.sharedWith) : t.challenge.alone}
                    </span>
                    <span className="reveal-word-points">
                      +{word.settled}
                      {word.settled > word.points && (
                        <small className="challenge-bonus">{t.challenge.bonus(Math.round((UNIQUE_WORD_BONUS - 1) * 100))}</small>
                      )}
                    </span>
                    {rivals && <Chevron open={unfolded} />}
                  </button>
                  {unfolded && <Answers detail={detail} word={word} />}
                </li>
              )
            })}
          </ol>
        </>
      )}
    </section>
  )
}

/** What tells a row it unfolds. */
function Chevron({ open }: { open: boolean }) {
  return (
    <svg className={`row-chevron${open ? ' row-chevron--open' : ''}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}

interface ChallengeBoardProps {
  detail: ChallengeDetail
  /** Something changed on the server: the caller reads the challenge again. */
  onChanged(): void
  /** The challenge closed while the board was open: the way to its recap. */
  onOpenFinal?(): void
  /** The player's own run, while they have not played it: kept at the foot of the screen. */
  onPlay?(): void
  /** The sheet opens at once, on a challenge just made from a run's summary. */
  sharing?: boolean
}

/**
 * The challenge as it stands, before the player's run as after: who leads,
 * the standings settled again each time a player joins, then the seats still
 * to play — who is playing right now, who has only sat down —, with the way
 * to bring players in, and the player's own run, always at hand.
 */
export function ChallengeBoard({ detail, onChanged, onOpenFinal, onPlay, sharing = false }: ChallengeBoardProps) {
  const t = useT()
  const { guestPending } = useOpenChallenge()
  const open = useFeature('openChallenge')
  const [sheet, setSheet] = useState<'no' | 'fresh' | 'more'>(sharing ? 'fresh' : 'no')
  const standings = settleChallenge(detail.players)
  const mine = standings.find((standing) => playerOf(detail)(standing.playerId)?.me)
  const fresh = useFreshPlayers(detail)
  const arrival = useArrival(detail)
  const me = detail.players.find((player) => player.me)
  const toPlay = onPlay && me?.playedAt === null && !detail.finished ? onPlay : undefined
  const sharable = open && !detail.finished

  return (
    <div className={`challenge-columns${mine ? ' challenge-columns--split' : ''}`}>
      <div className="challenge-column">
        <section className="panel challenge-board">
          <LeadLine detail={detail} standings={standings} />
          {arrival && (
            <p className="challenge-arrival" role="status">
              {arrival}
            </p>
          )}
          {standings.length > 0 && <Standings detail={detail} standings={standings} fresh={fresh} />}
          <Waiting detail={detail} />
          {standings.length > 1 && <p className="note">{t.challenge.rules}</p>}
        </section>
        {guestPending && <GuestScore />}
        {onOpenFinal && (
          <button type="button" className="btn btn--blue btn--block" onClick={onOpenFinal}>
            {t.challenge.overPop.open}
          </button>
        )}
      </div>
      <div className="challenge-column">
        {mine && <MyWords detail={detail} standing={mine} />}
        {(toPlay || sharable) && (
          <div className={`challenge-foot${toPlay ? '' : ' challenge-foot--share'}`}>
            {toPlay && (
              <button type="button" className="btn btn--play btn--block" onClick={toPlay}>
                <span>{t.openChallenge.lobby.playMine}</span>
                <span className="play-glyph" aria-hidden="true">
                  <Shape kind="circle" tint="yellow" />
                  <span className="motion play-triangle">
                    <Shape kind="triangle" tint="red" />
                  </span>
                </span>
              </button>
            )}
            {sharable &&
              (toPlay ? (
                <button type="button" className="btn btn--blue challenge-foot-share" onClick={() => setSheet('more')} aria-label={t.openChallenge.lobby.shareAria}>
                  <ShareGlyph />
                </button>
              ) : (
                <button type="button" className="btn btn--blue btn--block" data-track="challenge-share-link" onClick={() => setSheet('more')}>
                  {mine ? t.openChallenge.shareResult : t.openChallenge.shareLink}
                  <ShareGlyph />
                </button>
              ))}
          </div>
        )}
        {sheet !== 'no' && (
          <ChallengeShare
            detail={detail}
            fresh={sheet === 'fresh'}
            onClose={() => setSheet('no')}
            onPlay={toPlay}
            onChanged={onChanged}
          />
        )}
      </div>
    </div>
  )
}

function ShareGlyph() {
  return (
    <svg className="share-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="18" cy="5" r="2.5" />
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="19" r="2.5" />
      <path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4" />
    </svg>
  )
}

/** Who leads, in one line: the first thing the board says. */
function LeadLine({ detail, standings }: { detail: ChallengeDetail; standings: readonly Standing[] }) {
  const t = useT()
  const leader = standings[0]
  const who = leader && playerOf(detail)(leader.playerId)
  const title = !leader
    ? t.openChallenge.lobby.nobody
    : who?.me
      ? t.openChallenge.lobby.youLead(formatNumber(t, leader.score))
      : t.openChallenge.lobby.leads(who?.anonymous ? t.openChallenge.anonymous : (who?.name ?? ''), formatNumber(t, leader.score))
  return (
    <div className="stack challenge-lead">
      <p className="eyebrow">
        {!detail.finished && <span className="live-dot" aria-hidden="true" />}
        {detail.finished ? t.challenge.final : t.openChallenge.seats(detail.players.length, hoursLeft(detail.expiresAt))}
      </p>
      <h2 className="challenge-lead-title">{title}</h2>
    </div>
  )
}

/** The seats still to play, under the standings: playing now, the player's own, the others. */
function Waiting({ detail }: { detail: ChallengeDetail }) {
  const t = useT()
  if (detail.finished) return null
  const { shown, hidden } = waitingSeats(detail.players)
  if (shown.length === 0) return null
  return (
    <div className="standings challenge-waiting-seats">
      {shown.map((player) => (
        <div key={player.playerId} className={`standing standing--waiting${player.me ? ' standing--me' : ''}`}>
          <span className="rank">–</span>
          <Avatar choice={player.avatar} size="sm" />
          <span className="name challenge-standing-name">
            {player.me ? t.challenge.you : player.anonymous ? t.openChallenge.anonymous : player.name}
          </span>
          {player.playing ? (
            <span className="challenge-seat-state challenge-seat-state--playing">
              <span className="live-dot" aria-hidden="true" />
              {t.openChallenge.lobby.playing}
            </span>
          ) : (
            <span className="challenge-seat-state">{player.me ? t.openChallenge.lobby.yourTurn : t.challenge.notYet}</span>
          )}
        </div>
      ))}
      {hidden > 0 && <p className="note">{t.openChallenge.lobby.moreWaiting(hidden)}</p>}
    </div>
  )
}

const ARRIVAL_MS = 4_000

/** The line a newcomer's arrival leaves on the board for a few seconds; nothing at the first reading. */
function useArrival(detail: ChallengeDetail): string | null {
  const t = useT()
  const known = useRef<ReadonlySet<string> | null>(null)
  const [line, setLine] = useState<string | null>(null)
  const ids = detail.players.map((player) => player.playerId).join()
  useEffect(() => {
    const before = known.current
    known.current = new Set(detail.players.map((player) => player.playerId))
    if (!before) return
    const arrived = detail.players.filter((player) => !player.me && !before.has(player.playerId))
    if (arrived.length === 0) return
    const named = arrived.length === 1 && !arrived[0]!.anonymous ? arrived[0]!.name : null
    setLine(named ? t.openChallenge.lobby.joined(named) : t.openChallenge.lobby.someone)
    sound.sent()
    const timer = setTimeout(() => setLine(null), ARRIVAL_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids])
  return line
}

/**
 * Who stood in these standings when the player last read them, kept from the
 * opening of the screen: anyone who played since wears « nouveau » until the
 * next visit.
 */
function useFreshPlayers(detail: ChallengeDetail): ReadonlySet<string> {
  const [seen] = useState(() => seenPlayers(detail.id))
  const played = detail.players.filter((player) => player.playedAt !== null && !player.me).map((player) => player.playerId)
  const key = played.join()
  useEffect(() => {
    rememberSeenPlayers(detail.id, played)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.id, key])
  // A first visit has nothing to compare with: nobody is new to it.
  return new Set(seen ? played.filter((id) => !seen.has(id)) : [])
}

/** A portal's guest played before having an account: the score waits for one. */
function GuestScore() {
  const t = useT()
  const { onSignIn } = useOpenChallenge()
  return (
    <section className="panel stack guest-score">
      <p className="note">{t.openChallenge.guestLead}</p>
      {onSignIn && (
        <button type="button" className="btn btn--play btn--block" onClick={onSignIn}>
          {t.openChallenge.signInScore}
        </button>
      )}
    </section>
  )
}

const wordTarget = (word: { categoryId: string; key: string }) => `word:${word.categoryId}:${word.key}`

function WordList({
  words,
  detail,
  title,
  reactions,
}: {
  words: readonly TalliedWord[]
  detail: ChallengeDetail
  title: string
  reactions: RecapReactions
}) {
  const t = useT()
  const player = playerOf(detail)
  if (words.length === 0) return null
  const names = (ids: readonly string[]) =>
    ids.map((id) => (player(id)?.me ? t.challenge.you : (player(id)?.name ?? ''))).join(', ')
  return (
    <section className="stack">
      <p className="section-title">{title}</p>
      <ol className="reveal-words">
        {words.map((word) => {
          const target = wordTarget(word)
          return (
            <li key={target} className="challenge-word-item">
              <Reactable target={target} reactions={reactions}>
                <span className="reveal-word challenge-word">
                  <LetterMark letter={word.letter} motif={categoryMotif(word.categoryId)} size="sm" />
                  <span className="reveal-word-text">
                    {capitalized(word.display)}
                    <span className="reveal-word-category">
                      {categoryText(t, word.categoryId).label} · {names(word.players)}
                    </span>
                  </span>
                  {word.tier !== 'courant' ? <TierTag tier={word.tier} /> : <span />}
                  <span className="reveal-word-points">×{word.players.length}</span>
                </span>
              </Reactable>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function Trophies({ detail, reactions }: { detail: ChallengeDetail; reactions: RecapReactions }) {
  const t = useT()
  const trophies = awardTrophies(detail.players)
  const player = playerOf(detail)
  if (trophies.length === 0) return null
  return (
    <section className="stack">
      <p className="section-title">{t.challenge.trophiesTitle}</p>
      <ul className="trophies">
        {trophies.map((trophy, index) => {
          const [name, line] = t.challenge.trophies[trophy.id]
          const who = player(trophy.playerId)
          const tint = TROPHY_TINTS[trophy.id]
          return (
            <li key={trophy.id} className="trophy-item" style={{ '--i': index } as CSSProperties}>
              <Reactable target={`trophy:${trophy.id}`} reactions={reactions}>
                <span className="trophy">
                  <span className="trophy-mark" style={{ background: `var(--${tint})` }} aria-hidden="true">
                    <TrophyIcon id={trophy.id} tint={onTint(tint)} />
                  </span>
                  <span className="trophy-text">
                    <strong>{name}</strong>
                    <span>
                      {who && <Avatar choice={who.avatar} size="sm" />}
                      <span className="trophy-who">{who?.me ? t.challenge.you : who?.name}</span>
                    </span>
                    <span className="note">{line(trophy.value, capitalized(trophy.word ?? ''))}</span>
                  </span>
                </span>
              </Reactable>
            </li>
          )
        })}
      </ul>
      {reactions.canReact && <p className="note">{t.challenge.reactHint}</p>}
    </section>
  )
}

/** The words everyone had and nobody had: behind a toggle, the recap is long enough. */
function MoreStats({ detail, reactions }: { detail: ChallengeDetail; reactions: RecapReactions }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const shared = mostSharedWords(detail.players)
  const unique = uniqueWords(detail.players)
  if (shared.length === 0 && unique.length === 0) return null
  return (
    <>
      <button type="button" className="btn btn--ghost btn--block" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? t.challenge.lessStats : t.challenge.moreStats}
        <Chevron open={open} />
      </button>
      {open && (
        <>
          <WordList words={shared} detail={detail} title={t.challenge.mostShared} reactions={reactions} />
          <WordList words={unique} detail={detail} title={t.challenge.mostUnique} reactions={reactions} />
        </>
      )}
    </>
  )
}

interface ChallengeRecapProps {
  detail: ChallengeDetail
  /** The first opening of the recap: the standings come out one by one, the winner last. */
  suspense?: boolean
  onRevealed?(): void
  /** Resolves false when neither a rematch of one's own nor the existing one could be reached. */
  onRematch(detail: ChallengeDetail): Promise<boolean>
  onReact(target: string, emoji: ReactionEmoji | null): Promise<boolean>
}

/** The closing débrief: final standings, the words everyone had and nobody had, and the trophies. */
export function ChallengeRecap({ detail, suspense = false, onRevealed, onRematch, onReact }: ChallengeRecapProps) {
  // A rematch is a friends' challenge: closed with them, by a host or the table of features.
  const rematching = useFeature('challenges')
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const standings = settleChallenge(detail.players)
  const me = detail.players.find((player) => player.me)
  const mine = standings.find((standing) => standing.playerId === me?.playerId)
  const player = playerOf(detail)
  const reacting = useFeature('reactions')
  const reactions = useRecapReactions(
    detail.reactions,
    me?.playerId,
    reacting && me?.playedAt !== null && me !== undefined,
    (id) => player(id)?.name ?? '',
    onReact,
  )
  const revealed = useReveal(standings.length, suspense, onRevealed)
  // Each veil lifts on a note one step higher; the winner's waits under a music box winding up.
  const heardVeil = useRef(revealed)
  useEffect(() => {
    if (!suspense || revealed === heardVeil.current) return
    heardVeil.current = revealed
    const count = standings.length
    if (revealed < count) sound.unveil(revealed - 1)
    if (revealed === count - 1 && count > 1) sound.suspense(REVEAL_DRUMROLL_MS / 1000)
    if (revealed === count) sound.crowned(standings[0]?.playerId === me?.playerId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed])
  // The music steps aside for the whole reveal, and comes back once the winner's fanfare has rung out.
  const revealing = suspense && revealed < standings.length
  useEffect(() => {
    if (!suspense) return
    if (revealing) {
      holdMusic(true)
      return
    }
    const timer = setTimeout(() => holdMusic(false), CROWNED_RING_MS)
    return () => clearTimeout(timer)
  }, [suspense, revealing])
  useEffect(() => () => holdMusic(false), [])
  const standingsPanel = (
    <section className="panel">
      <p className="section-title">{t.challenge.final}</p>
      <Standings detail={detail} standings={standings} revealed={revealed} crown={suspense} lift={suspense} />
      {revealed === standings.length && <p className="note">{t.challenge.rules}</p>}
    </section>
  )
  // The rest of the recap would give the winner away: it waits for the reveal.
  // A fragment either way: the panel stays the same element as the rest comes in.
  if (revealed < standings.length) return <>{standingsPanel}</>

  return (
    <>
      {standingsPanel}
      <ScoreRace standings={standings} player={player} />
      <Trophies detail={detail} reactions={reactions} />
      {mine && <MyWords detail={detail} standing={mine} />}
      <MoreStats detail={detail} reactions={reactions} />
      <ShareRecap detail={detail} />
      {me?.playedAt !== null && me !== undefined && rematching && (
        <div className="stack">
          {failed && <p className="note note--warn">{t.challenge.rematchFailed}</p>}
          <button
            type="button"
            className="btn btn--play btn--block"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              const ok = await onRematch(detail)
              setBusy(false)
              setFailed(!ok)
            }}
          >
            <span>{busy ? t.wait : detail.nextId ? t.challenge.joinRematch : t.challenge.rematch}</span>
            <span className="play-glyph" aria-hidden="true">
              <Shape kind="circle" tint="yellow" />
              <span className="motion play-triangle">
                <Shape kind="triangle" tint="red" />
              </span>
            </span>
          </button>
        </div>
      )}
    </>
  )
}

/** The feedback a share leaves under its button: copied, or why nothing left. */
function useShareNote(): [string | null, (feedback: ShareFeedback) => void] {
  const t = useT()
  const [note, setNote] = useState<string | null>(null)
  return [
    note,
    (feedback) =>
      setNote(
        feedback === 'copied'
          ? t.openChallenge.copied
          : feedback === 'failed'
            ? t.openChallenge.shareFailed
            : feedback === 'closed'
              ? t.openChallenge.joins.finished
              : null,
      ),
  ]
}

/** Once over, the result alone: the link of a finished challenge leads nowhere. */
function ShareRecap({ detail }: { detail: ChallengeDetail }) {
  const t = useT()
  const open = useFeature('openChallenge')
  const [busy, setBusy] = useState(false)
  const [note, tell] = useShareNote()
  const [cheer, celebrate] = useShareCheer()
  if (!open) return <ShareSoon />
  if (!detail.players.some((player) => player.me && player.playedAt !== null)) return null
  return (
    <div className="stack">
      <button
        type="button"
        className="btn btn--ghost btn--block"
        data-track="challenge-share-recap"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          const feedback = await shareChallengeLink(t, detail, true)
          tell(feedback)
          celebrate(feedback)
          setBusy(false)
        }}
      >
        {busy ? t.openChallenge.sharing : t.openChallenge.shareResult}
        <ShareCheer cheer={cheer} />
      </button>
      {note && <p className="note">{note}</p>}
    </div>
  )
}

function Lineup({ categoryIds }: { categoryIds: readonly string[] }) {
  const t = useT()
  return (
    <p className="challenge-lineup">
      {categoryIds.map((id) => (
        <span key={id} className="tag tag--plain">
          {categoryText(t, id).label}
        </span>
      ))}
    </p>
  )
}

interface ChallengeScreenProps {
  id: string
  onPlay(detail: ChallengeDetail): void
  onRematch(detail: ChallengeDetail): Promise<boolean>
  onBack(): void
  /** Just made from a run's summary: its sharing sheet opens at once. */
  sharing?: boolean
}

// No push reaches an open screen: the board asks again while others play,
// often enough that an arrival or a run under way shows within seconds.
const WATCH_MS = 4_000

/** One challenge, opened from the home screen: to play, under way, or over. */
export function ChallengeScreen({ id, onPlay, onRematch, onBack, sharing }: ChallengeScreenProps) {
  const [detail, setDetail] = useState<ChallengeDetail | null | 'loading'>('loading')
  const [held, setHeld] = useState<Held>('no')
  const [suspense] = useState(() => !recapRevealed(id))
  const load = () =>
    fetchChallenge(id).then((next) =>
      setDetail((current) => {
        // Closed under the player's eyes: the board they were reading stays, and a pop offers the recap.
        const watched = typeof current === 'object' && current !== null && !current.finished
        if (watched && next?.finished && current.players.some((player) => player.me && player.playedAt !== null)) setHeld('pop')
        // A failed poll keeps what was shown rather than blanking the screen.
        return next ?? (typeof current === 'object' ? current : null)
      }),
    )

  useEffect(() => {
    setDetail('loading')
    load()
    window.scrollTo(0, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const waiting = typeof detail === 'object' && detail !== null && !detail.finished
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), WATCH_MS)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, id])

  // A recap read is set aside on its own: it waits among the statistics' old
  // challenges, and comes back home only if something new happens to it.
  const recap = typeof detail === 'object' && detail !== null && detail.finished && held === 'no' ? detail : null
  useEffect(() => {
    if (!recap) return
    markChallengeSeen(id, 'recap')
    clearPushes([`recap:${id}`])
    rememberWinner(id, winnerOf(recap))
    hideChallengeDetail(recap)
  }, [recap, id])

  return (
    <ChallengeView
      detail={detail}
      held={held}
      suspense={suspense}
      onRevealed={() => markRecapRevealed(id)}
      onHold={setHeld}
      onPlay={onPlay}
      onRematch={onRematch}
      onReact={(target, emoji) => reactInChallenge(id, target, emoji)}
      onBack={onBack}
      onChanged={load}
      sharing={sharing}
    />
  )
}

/** A challenge that closed while its board was open: the pop, then the board kept until asked. */
type Held = 'no' | 'pop' | 'board'


interface ChallengeViewProps extends Omit<ChallengeScreenProps, 'id'> {
  detail: ChallengeDetail | null | 'loading'
  held?: Held
  onHold?(held: Held): void
  suspense?: boolean
  onRevealed?(): void
  onChanged(): void
  onReact(target: string, emoji: ReactionEmoji | null): Promise<boolean>
}

/** The challenge screen once read: the debug board shows it without a server. */
export function ChallengeView({
  detail,
  held = 'no',
  onHold,
  suspense = false,
  onRevealed,
  onPlay,
  onRematch,
  onReact,
  onBack,
  onChanged,
  sharing = false,
}: ChallengeViewProps) {
  const t = useT()
  const finished = detail !== 'loading' && detail !== null && detail.finished && held === 'no'
  const openFinal = () => {
    onHold?.('no')
    window.scrollTo(0, 0)
  }
  // Une fois ma partie jouée, un écran large range mes mots à côté du classement.
  const split = detail !== 'loading' && !!detail && !finished && detail.players.some((player) => player.me && player.playedAt !== null)
  return (
    <div className={`sheet cascade challenge-screen${split ? ' challenge-screen--wide' : ''}`}>
      <div className="subpage-head">
        <button type="button" className="subpage-back" onClick={onBack} aria-label={t.challenge.back}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1 className="subpage-title">{detail !== 'loading' && detail ? challengeTitle(t, detail) : t.challenge.title}</h1>
      </div>

      {detail === 'loading' && <p className="note" role="status">{t.loading}</p>}
      {detail === null && <p className="note note--warn">{t.challenge.loadFailed}</p>}

      {detail !== 'loading' && detail && (
        <>
          <Lineup categoryIds={detail.categoryIds} />
          {finished ? (
            <ChallengeRecap detail={detail} suspense={suspense} onRevealed={onRevealed} onRematch={onRematch} onReact={onReact} />
          ) : (
            <ChallengeBoard
              detail={detail}
              onChanged={onChanged}
              onOpenFinal={detail.finished ? openFinal : undefined}
              onPlay={() => onPlay(detail)}
              sharing={sharing}
            />
          )}
          {held === 'pop' && (
            <ChallengeNotice
              challenge={{ ownerName: detail.ownerName, players: detail.players.length, expiresAt: detail.expiresAt }}
              kind="recap"
              onLater={() => onHold?.('board')}
              onGo={openFinal}
            />
          )}
        </>
      )}

      <button type="button" className="btn btn--ghost btn--block" onClick={onBack}>
        {t.challenge.home}
      </button>
    </div>
  )
}
