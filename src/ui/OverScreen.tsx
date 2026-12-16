import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { achievementIcon, achievementReward, newlyEarnedAchievements } from '../domain/achievements'
import { inGround, type AvatarChoice } from '../domain/avatar'
import type { Boards } from '../domain/boards'
import { compactWord } from '../domain/text'
import { levelFor, levelProgress, type Profile } from '../domain/progression'
import { pickShowsAd, picksOwed } from '../domain/unlocks'
import type { Run } from '../domain/run'
import { categoryText, formatNumber, useT } from '../i18n'
import type { Account, BanOutcome, ChallengeDetail, Submission } from '../lib/cloud'
import type { Proposal } from '../state/session'
import { adsSupported } from '../lib/native'
import { sound } from '../lib/sound'
import { AccountPanel, type AccountActions } from './AccountPanel'
import { TUNING } from '../domain/tuning'
import { ChallengeBoard } from './ChallengeScreen'
import { Avatar } from './Avatar'
import { Figure, Shape } from './bauhaus'
import { achievementText } from './achievementText'
import { RankMove } from './RankMove'
import { UnlockScreen } from './UnlockScreen'
import { PowerOfferScreen } from './PowerOfferScreen'
import { BonusOfferScreen } from './BonusOfferScreen'
import { powerPicksOwed } from '../domain/powers'
import { bonusesOwed, type BonusId } from '../domain/bonus'
import { reducedMotion, useTween } from './useCountUp'
import { ShareSoon } from './ShareSoon'
import { shareRunResult } from './share'
import { CrowdGlyph } from './CrowdGlyph'
import { ShareCheer, useShareCheer } from './ShareCheer'
import { RequestRow, type RequestEntry } from './RequestsPage'
import { todayKey } from '../lib/today'
import { isPlus, revealBudget, type HiddenAnswer } from '../domain/perks'
import { FlagWordCard, type FlagWord } from './StatsPage'
import { Reveal } from './Reveal'
import { PoolSummary } from './PoolResult'
import type { PoolResult } from '../lib/cloud'
import { useFeature } from './features'
import { host } from '../platform'
import { LevelUpScreen } from './LevelUpScreen'

/** A word proposed during the run, and what the server holds of it — nothing while it still waits on the device. */
export interface RunProposal {
  proposal: Proposal
  submission: Submission | null
}

interface OverScreenProps {
  run: Run
  profile: Profile
  profileBefore: Profile
  /** The reveal has played once: coming back from the avatar editor lands on the summary. */
  revealed: boolean
  onRevealed(): void
  /** True while the summary itself is up: the recap revealed, no offer screen or its celebration in the way. */
  onSummary?(shown: boolean): void
  /** The dictionary language, for the words the unlock screen types out. */
  lang: string
  avatar: AvatarChoice
  /** Null while the game runs without a server: there is no account to offer. */
  account: Account | null
  accountActions: AccountActions
  /** The boards as the run started, and as they stand once it reached the server: null until then, or without one. */
  boardsBefore?: Boards | null
  boardsAfter?: Boards | null
  /** The named account's display name; an anonymous player is not on the boards. */
  me?: string | null
  /**
   * The words the player himself got into the dictionary (`compactWord`), in
   * the run's language: the game says so, quietly, wherever they come back.
   */
  mine?: ReadonlySet<string>
  /** What this run proposed: the last screen hands each request back. */
  proposals?: readonly RunProposal[]
  onCorrectProposal?(proposal: Proposal, display: string): Promise<boolean>
  onWithdrawProposal?(proposal: Proposal): Promise<boolean>
  /** Ouvre l'éditeur, sur le design touché quand le succès qui l'a valu dit lequel. */
onAvatar(design?: number): void
  onChoose(categoryId: string): void
  onChoosePower(powerId: string): void
  onChooseBonus(bonusId: string): void
  /** The bonus cards this player is never dealt (`barredBonuses`): they change which levels pay a category. */
  barredBonuses?: readonly BonusId[]
  onReplay(): void
  onHome(): void
  /** A new open challenge, played at once (0133); resolves false when it could not open. Absent where it cannot. */
  onChallengeFriends?(): Promise<boolean>
  /**
   * Set for a challenge run: its board takes the summary's place. `sending`
   * until the run has reached the challenge, `failed` if it never did.
   */
  challenge?: ChallengeDetail | 'sending' | 'waiting' | 'failed'
  onChallengeChanged?(): void
  /** Set for a run in a ranked pool (0130): its settled pairs take the summary's place, like a challenge's board. */
  pool?: PoolResult | 'sending' | 'failed'
  /** The prompts the run skipped, each hiding a word it could have taken. */
  hidden?: readonly HiddenAnswer[]
  /** Those already uncovered in this run, by `promptKey`. */
  uncovered?: ReadonlyMap<string, string>
  /** One hidden word uncovered: spends one of the day's reveals. */
  onPeek?(answer: HiddenAnswer): void
  /** A rewarded ad watched through: one more reveal today. */
  onAd?(): void
  /** The break after the recap owed an ad that Premium spared. */
  onAdSpared?(): void
  /**
  * Signals a word of the run — said, or still hidden — to the other
  * moderators, as the history's recap does; absent for a player who is not
  * one, which is what keeps the summary from offering the gesture.
  */
  onFlag?(word: FlagWord, reason: string): Promise<BanOutcome>
  /**
   * Faux pour un mode de la réserve : son score ne bat aucun record et ne
   * rapporte rien — le bilan le montre sans le comparer à rien.
   */
  ranked?: boolean
}

export function OverScreen({ run, revealed, onRevealed, onSummary, lang, ...summary }: OverScreenProps) {
  const { profile, profileBefore, onChoose, onChoosePower, onChooseBonus, ranked = true } = summary
  // Held from the pick to the end of its celebration: the offer is off the
  // table as soon as the pick is kept, and the screen must outlive it.
  const [celebrating, setCelebrating] = useState<'category' | 'power' | 'bonus' | null>(null)
  // Each offer gets a fresh screen: a second pick owed deals the next one.
  const [round, setRound] = useState(0)
  // A reveal's ad in the recap stands for the break that follows it.
  const sawAd = useRef(false)
  const [adNotice, setAdNotice] = useState(false)
  // A level reached is shown once, before the offers it brings.
  const [levelSeen, setLevelSeen] = useState(false)
  const powers = useFeature('powers')
  const adBreaks = useFeature('adBreaks')
  const t = useT()

  // A challenge run beats no record: it does not count for one.
  const previousBest = ranked && profileBefore.runs > 0 && !summary.challenge && !summary.pool ? profileBefore.bestScore : null
  if (!revealed) {
    return (
      <>
      <Reveal
        run={run}
        previousBest={previousBest}
        mine={summary.mine}
        hidden={summary.hidden ?? []}
        budget={revealBudget(profile, todayKey(), host.unlimitedReveals)}
        uncovered={summary.uncovered}
        onPeek={summary.onPeek}
        onAd={summary.onAd}
        onAdShown={() => {
          sawAd.current = true
        }}
        onFlag={summary.onFlag}
        flagCard={(word, close) =>
          summary.onFlag && (
            <FlagWordCard
              word={word}
              category={categoryText(t, word.categoryId).label}
              onFlag={(reason) => summary.onFlag!(word, reason)}
              onClose={close}
            />
          )
        }
        onNext={() =>
          void host
            .breakAfterRecap(isPlus(profile) || !adBreaks, sawAd.current, () => {
              setAdNotice(true)
              return new Promise((resolve) => setTimeout(resolve, AD_NOTICE_MS))
            })
            .then((done) => {
              setAdNotice(false)
              if (done === 'spared') summary.onAdSpared?.()
              onRevealed()
            })
        }
      />
      {adNotice && (
        <p className="ad-notice" role="status">
          {t.over.adNotice}
        </p>
      )}
      </>
    )
  }
  const levelled = levelFor(profile.xp) > levelFor(profileBefore.xp)
  if (levelled && !levelSeen && celebrating === null) {
    const reward =
      profile.offer.length > 0 || (powers && profile.powerOffer.length > 0) || (host.levelBonuses && profile.bonusOffer.length > 0)
    return <LevelUpScreen level={levelFor(profile.xp)} reward={reward} onDone={() => setLevelSeen(true)} />
  }
  // Categories first, then powers: the sixth category and the first power come on the same level.
  if ((profile.offer.length > 0 && celebrating !== 'power' && celebrating !== 'bonus') || celebrating === 'category') {
    return (
      <UnlockScreen
        key={round}
        offer={profile.offer}
        lang={lang}
        owed={picksOwed(profile, summary.barredBonuses, host.levelBonuses)}
        level={levelled ? levelFor(profile.xp) : null}
        withAd={adsSupported() && pickShowsAd(profile)}
        onChoose={(id) => {
          setCelebrating('category')
          onChoose(id)
        }}
        onDone={() => {
          setCelebrating(null)
          setRound(round + 1)
        }}
      />
    )
  }
  if ((powers && profile.powerOffer.length > 0 && celebrating !== 'bonus') || celebrating === 'power') {
    return (
      <PowerOfferScreen
        key={`power-${round}`}
        offer={profile.powerOffer}
        owed={powerPicksOwed(profile)}
        level={levelled ? levelFor(profile.xp) : null}
        onChoose={(id) => {
          setCelebrating('power')
          onChoosePower(id)
        }}
        onDone={() => {
          setCelebrating(null)
          setRound(round + 1)
        }}
      />
    )
  }
  if ((host.levelBonuses && profile.bonusOffer.length > 0) || celebrating === 'bonus') {
    return (
      <BonusOfferScreen
        key={`bonus-${round}`}
        offer={profile.bonusOffer}
        owed={bonusesOwed(profile, summary.barredBonuses, host.levelBonuses)}
        level={levelled ? levelFor(profile.xp) : null}
        profile={profile}
        onChoose={(id) => {
          setCelebrating('bonus')
          onChooseBonus(id)
        }}
        onDone={() => {
          setCelebrating(null)
          setRound(round + 1)
        }}
      />
    )
  }
  return (
    <>
      {summary.challenge || summary.pool ? <ChallengeSummary {...summary} challenge={summary.challenge} /> : <Summary run={run} {...summary} />}
      {onSummary && <SummaryMark onSummary={onSummary} />}
    </>
  )
}

/** Tells the caller, while it is mounted, that the summary is what the player is looking at. */
function SummaryMark({ onSummary }: { onSummary(shown: boolean): void }) {
  useEffect(() => {
    onSummary(true)
    return () => onSummary(false)
  }, [onSummary])
  return null
}

type SummaryProps = Omit<OverScreenProps, 'revealed' | 'onRevealed' | 'onSummary' | 'lang'>

/** Second screen: what the run was worth beyond its score. */
function Summary({
  run,
  profile,
  profileBefore,
  ranked = true,
  avatar,
  account,
  accountActions,
  boardsBefore,
  boardsAfter,
  me,
  mine,
  proposals,
  onCorrectProposal,
  onWithdrawProposal,
  onAvatar,
  onReplay,
  onHome,
  onChallengeFriends,
}: SummaryProps) {
  const t = useT()
  const leaderboards = useFeature('leaderboards')
  // The reveal may have scrolled down its list: the summary reads from the top.
  // Braced: recent Chrome returns a promise from scrollTo, which React would
  // take for a clean-up function and crash on.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])
  const record = ranked && run.score > profileBefore.bestScore && run.score > 0
  const ours = mine ? run.found.filter((found) => mine.has(compactWord(found.display))).length : 0

  return (
    <div className="sheet cascade over-sheet">
      {/* Deux volets que le téléphone ne voit pas (`display: contents`) : le
          cadre paysage de CrazyGames pose la partie et « Rejouer » à gauche, ce
          qu'elle a rapporté en plus à droite, et une seule colonne quand il
          n'y a rien en plus. */}
      <div className="over-pane over-pane--run cascade">
        <XpGain from={profileBefore.xp} to={profile.xp} />

        <div className="figures figures--three">
          <Figure tint="yellow" value={run.found.length} label={t.over.words(run.found.length)} />
          <Figure tint="red" value={run.bestCombo} label={t.over.bestCombo} />
          <Figure
            tint="blue"
            value={formatNumber(t, profile.bestScore)}
            label={record ? t.over.newRecord : t.over.record}
          />
        </div>

        {ours > 0 && <p className="note mine-note">{t.over.mineNote(ours)}</p>}
      </div>

      <div className="over-pane over-pane--more cascade">
        <Earned profileBefore={profileBefore} profile={profile} avatar={avatar} onAvatar={onAvatar} />

        <RunRequests
          proposals={proposals ?? []}
          onCorrect={onCorrectProposal}
          onWithdraw={onWithdrawProposal}
        />

        {me && leaderboards && boardsBefore && boardsAfter && (
          <RankMove title={t.over.dayBoard} before={boardsBefore.day} after={boardsAfter.day} me={me} />
        )}

        {(account?.anonymous || account?.needsName) && (
          <AccountPanel
            title={t.over.keepTitle}
            lead={t.over.keepLead}
            needsName={account.needsName}
            {...accountActions}
          />
        )}
        {/* « Défier mes amis » is the one way to share a run: its link leads to a game. */}
        {!onChallengeFriends && <RunShare run={run} record={record} />}
      </div>

      <div className="stack over-actions">
        <button type="button" className="btn btn--play btn--block" onClick={onReplay}>
          <span>{t.over.replay}</span>
          <span className="play-glyph" aria-hidden="true">
            <Shape kind="circle" tint="yellow" />
            <span className="motion play-triangle">
              <Shape kind="triangle" tint="red" />
            </span>
          </span>
        </button>
        {onChallengeFriends && <ChallengeFriends onChallenge={onChallengeFriends} />}
        <button type="button" className="btn btn--ghost btn--block" onClick={onHome}>
          {t.over.home}
        </button>
      </div>
    </div>
  )
}


/**
 * Les mots proposés pendant la partie, sur le dernier écran : tant qu'ils
 * attendent, l'orthographe se corrige et la demande se retire, comme dans
 * « Mes demandes ». Le serveur a le dernier mot sur l'orthographe — un
 * modérateur a pu la corriger avant de valider.
 */
function RunRequests({
  proposals,
  onCorrect,
  onWithdraw,
}: {
  proposals: readonly RunProposal[]
  onCorrect?(proposal: Proposal, display: string): Promise<boolean>
  onWithdraw?(proposal: Proposal): Promise<boolean>
}) {
  const t = useT()
  // Un geste perdu — serveur muet, ou modérateur qui a voté entre-temps — se
  // dit ici, comme dans « Mes demandes » : sans quoi « Retirer » ne ferait
  // rien, sans rien dire.
  const [failed, setFailed] = useState(false)
  if (proposals.length === 0) return null

  const act = async (work: Promise<boolean>): Promise<boolean> => {
    const ok = await work
    setFailed(!ok)
    return ok
  }

  return (
    <section className="panel">
      <p className="section-title">{t.over.proposals}</p>
      <p className="note">{t.over.proposalsLead}</p>
      <ul className="requests">
        {proposals.map(({ proposal, submission }) => {
          const entry: RequestEntry = submission
            ? {
                source: 'server',
                key: submission.id,
                categoryId: submission.categoryId,
                display: submission.display,
                submission,
              }
            : {
                source: 'queued',
                key: `queued-${proposal.at}`,
                categoryId: proposal.categoryId,
                display: proposal.word,
                queued: proposal,
              }
          // Un mot refusé n'est plus une demande : il reste au bilan, sans geste.
          const waiting = submission === null || submission.status === 'pending'
          return (
            <RequestRow
              key={entry.key}
              entry={entry}
              note={submission?.status === 'accepted' ? t.requests.entered : undefined}
              onWithdraw={waiting && onWithdraw ? () => void act(onWithdraw(proposal)) : undefined}
              onCorrect={waiting && onCorrect ? (display) => act(onCorrect(proposal, display)) : undefined}
            />
          )
        })}
      </ul>
      {failed && <p className="note note--warn">{t.requests.failed}</p>}
    </section>
  )
}

/** The successes the run just earned — one clickable line each: the tile or the ink it opened, and what it asked. */
function Earned({
  profileBefore,
  profile,
  avatar,
  onAvatar,
}: Pick<OverScreenProps, 'profileBefore' | 'profile' | 'avatar' | 'onAvatar'>) {
  const t = useT()
  const avatars = useFeature('avatar')
  const achievements = newlyEarnedAchievements(profileBefore, profile)
  if (achievements.length === 0) return null
  return (
    <section className="panel earned">
      <p className="section-title">{t.over.earned(achievements.length)}</p>
      <ul className="earned-list">
        {achievements.map((achievement, index) => {
          const { design, colour } = achievementReward(achievement)
          // Une couleur seule se montre sur l'avatar porté : l'icône d'un succès
          // est une tuile qu'il n'ouvre pas, et s'y lirait comme gagnée.
          const tile =
            design !== null
              ? { ...avatar, design }
              : colour
                ? inGround(avatar, colour.id)
                : achievementIcon(achievement.id)
          return (
            <li key={achievement.id}>
              <button
                type="button"
                className="earned-line"
                style={{ '--i': index } as CSSProperties}
                onClick={() => onAvatar(design ?? undefined)}
              >
                <Avatar choice={tile} size="sm" />
                {colour && <span className="swatch-dot" style={{ background: colour.hex }} />}
                <span className="earned-line-name">{achievementText(t, achievement).name}</span>
                <span className="earned-line-how">{t.ach.how(achievement.goal)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {avatars ? (
        <button type="button" className="btn btn--ghost" onClick={() => onAvatar()}>
          {t.over.customize}
        </button>
      ) : null}
    </section>
  )
}

/**
 * After a challenge run: the XP, then the standings as they stand — settled
 * like a Petit Bac, and settled again as the others play.
 */
function ChallengeSummary({
  profile,
  profileBefore,
  avatar,
  onAvatar,
  onHome,
  proposals,
  onCorrectProposal,
  onWithdrawProposal,
  challenge,
  onChallengeChanged,
  pool,
}: Omit<SummaryProps, 'run' | 'challenge'> & { challenge?: ChallengeDetail | 'sending' | 'waiting' | 'failed' }) {
  const t = useT()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  return (
    <div className="sheet cascade">
      <XpGain from={profileBefore.xp} to={profile.xp} />
      <p className="note challenge-xp-note">{t.challenge.xpBonus(Math.round(TUNING['xp.challengeBonus'] * 100))}</p>
      <Earned profileBefore={profileBefore} profile={profile} avatar={avatar} onAvatar={onAvatar} />

      {pool ? <PoolSummary result={pool} /> : null}
      {challenge === 'sending' && <p className="note">{t.challenge.sending}</p>}
      {challenge === 'waiting' && <p className="note">{t.challenge.pushWaiting}</p>}
      {challenge === 'failed' && <p className="note note--warn">{t.challenge.pushFailed}</p>}
      {typeof challenge === 'object' && <ChallengeBoard detail={challenge} onChanged={() => onChallengeChanged?.()} />}

      <RunRequests proposals={proposals ?? []} onCorrect={onCorrectProposal} onWithdraw={onWithdrawProposal} />

      <button type="button" className="btn btn--play btn--block" onClick={onHome}>
        <span>{t.challenge.home}</span>
        <span className="play-glyph" aria-hidden="true">
          <Shape kind="circle" tint="yellow" />
          <span className="motion play-triangle">
            <Shape kind="triangle" tint="red" />
          </span>
        </span>
      </button>
    </div>
  )
}

/** The bar fills from where the run started, rolling over each level it crosses. */
// Long enough to read « Petite pause pub », short enough not to wait for it.
const AD_NOTICE_MS = 1000
const XP_MS = 1600
const XP_DELAY_MS = 450

function XpGain({ from, to }: { from: number; to: number }) {
  const t = useT()
  const xp = useTween(to, XP_MS, from, XP_DELAY_MS)
  const progress = levelProgress(xp)
  const levelledUp = progress.level > levelFor(from)

  useEffect(() => {
    if (to > from && !reducedMotion()) sound.xp(XP_MS / 1000, XP_DELAY_MS / 1000)
  }, [from, to])

  return (
    <section className="stack xp-gain">
      <div className="spread">
        <p className="section-title">{t.over.level(progress.level)}</p>
        <p className="xp-gain-amount">+{formatNumber(t, to - from)} XP</p>
      </div>
      <div className="progress">
        <span style={{ '--ratio': progress.ratio } as CSSProperties} />
      </div>
      <p className="note">
        {t.over.towards(Math.floor(progress.into), progress.span, progress.level + 1)}
      </p>
      {levelledUp && (
        <div className="unlock" key={progress.level}>
          <Shape kind="sun" tint="yellow" className="unlock-sun" />
          <p className="eyebrow">{t.over.levelUp}</p>
          <p className="unlock-text">{t.over.levelReached(progress.level)}</p>
        </div>
      )}
    </section>
  )
}

/** « Défier mes amis »: a new run that everyone else plays too, its link shared once it is in (0133). */
function ChallengeFriends({ onChallenge }: { onChallenge(): Promise<boolean> }) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <div className="stack challenge-friends">
      <button
        type="button"
        className="btn btn--blue btn--block btn--crowd"
        data-track="over-challenge-friends"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setFailed(false)
          const ok = await onChallenge()
          setBusy(false)
          setFailed(!ok)
        }}
      >
        <span>{busy ? t.wait : t.openChallenge.fromRun}</span>
        <CrowdGlyph onBlue />
      </button>
      {failed && <p className="note">{t.openChallenge.fromRunFailed}</p>}
    </div>
  )
}

/** The run's card to share; the old « coming soon » button where the open challenge is closed. */
function RunShare({ run, record }: { run: Run; record: boolean }) {
  const t = useT()
  const open = useFeature('challenges') && !host.challengeLinksOff
  const share = useFeature('share')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [cheer, celebrate] = useShareCheer()
  if (!open) return <ShareSoon />
  if (!share || run.score <= 0) return null
  return (
    <div className="stack">
      <button
        type="button"
        className="btn btn--ghost btn--block"
        data-track="over-share-result"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          const feedback = await shareRunResult(t, run, record)
          setBusy(false)
          celebrate(feedback)
          setNote(feedback === 'copied' ? t.openChallenge.copied : feedback === 'failed' ? t.openChallenge.shareFailed : null)
        }}
      >
        {busy ? t.openChallenge.sharing : t.openChallenge.shareResult}
        <ShareCheer cheer={cheer} />
      </button>
      {note && <p className="note">{note}</p>}
    </div>
  )
}
