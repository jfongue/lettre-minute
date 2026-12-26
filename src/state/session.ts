import { applyChallengeRun, applyPoolRun, BARRED_POWERS } from '../domain/challenge'
import { applyRun, levelFor, type Profile } from '../domain/progression'
import { bonusWeight, type RarityTier } from '../domain/rarity'
import { capitalized, normalizeWord } from '../domain/text'
import { chooseCategory, dealOffer, ownedCategoryIds } from '../domain/unlocks'
import { markRatingAsked, markRatingDone } from '../domain/rating'
import { premiereCategoryIds } from '../domain/catalogue'
import { ban, bannedOf, countPlusAdSkipped, countPlusReveal, creditRevealGifts, countPlusRun, grantRevealAd, joinPlus, learnFromProfessor, markBanIntroSeen, markFeedbackAsked, isPlus, markPlusThanked, spendReveal, unban } from '../domain/perks'
import { chooseBonus, dealBonusOffer, type BonusId } from '../domain/bonus'
import { choosePower, dealPowerOffer, equippedPowers, equipPower, grantPower, POWER_CHARGES, wearOrDrop, type PowerId } from '../domain/powers'
import { countsForProgress, type GameMode } from '../domain/modes'
import {
  arm,
  createRun,
  inspect,
  recall,
  markPowerUsed,
  freeLetter,
  runMilestones,
  skip as skipPrompt,
  submit,
  type Judge,
  type Run,
  type Verdict,
} from '../domain/run'
import { DEFAULT_RUN_TUNING, runTuning, type RunTuning } from '../domain/tuning'

/** `countdown` holds a dealt run whose clock has not started: categories announced, then 3, 2, 1. */
export type Phase = 'home' | 'loading' | 'countdown' | 'playing' | 'over'

export interface Session {
  phase: Phase
  profile: Profile
  judge: Judge | null
  run: Run | null
  /** Owned categories the run left out: tapping a dealt one during the countdown swaps it for the first of these. */
  reserve: readonly string[]
  /** Swaps Permutation still allows during the countdown; 0 without the power. */
  swapsLeft: number
  /** The challenge this run is played for, or null for a solo run. */
  challengeId: string | null
  /** La file classée en différé où cette partie a pris sa place (0130), ou null. */
  poolId: string | null
  /**
   * Cette partie de file compte aussi comme une partie seule — classements,
   * record — parce que le joueur n'a jamais joué sa grille (0154) : une file
   * rejouée, dont le bilan a montré les lettres, ne compte que pour son duel.
   */
  poolCounts: boolean
  /** The run is an attempt at the challenge of the moment: shared, never pushed, never counted for progress. */
  weekly: boolean
  /** What is in the field right now, judged on every keystroke. */
  draft: string
  live: Verdict | null
  /**
   * The word that just scored, kept a beat so the interface can celebrate it.
   * Its points and rarity are only ever shown here, once validated: while the
   * player types, the field says whether the word counts, never what it pays.
   */
  cheer: Cheer | null
  /** The words proposed during this run — the field acknowledges them inline, the last screen hands them back. */
  proposals: readonly Proposal[]
  /** The level held when the run started, so the end screen can announce what it opened. */
  levelBefore: number
  /** The profile as it stood before the run — what the end screen compares to announce new avatars and colours. */
  profileBefore: Profile
  error: string | null
}

/**
 * A word proposed while the dictionary did not know it, as it was typed. The
 * same shape as the queue on the device (`PendingSubmission`): a proposal lives
 * there until the server takes it, and a correction rewrites whichever holds it.
 */
export interface Proposal {
  word: string
  categoryId: string
  at: number
  lang: string
}

export interface Cheer {
  display: string
  points: number
  tier: RarityTier
  approximate: boolean
  edits: number
  joker: boolean
  /** Un mot que le Professeur avait proposé : marqué une fois, sans rien changer. */
  taught: boolean
  boost: number
  /** Validated by Célérité, without a tap. */
  auto: boolean
}

export type SessionAction =
  | { type: 'profile-loaded'; profile: Profile }
  | { type: 'play' }
  | {
      type: 'ready'
      judge: Judge
      seed: number
      categoryIds: readonly string[]
      reserve: readonly string[]
      /**
       * A challenge brings its own lineup, the powers picked for it and the
       * settings the server froze for it (`challenges.tuning`, 0125).
       */
      challenge?: { id: string; powers: readonly PowerId[]; tuning?: RunTuning }
      /** Une place dans une file classée : la graine de tous, aux réglages par défaut, avec les pouvoirs portés sauf Permutation (0155). */
      pool?: { id: string; counts?: boolean }
      /** Les pouvoirs sont fermés à ce joueur : la partie se joue sans, même portés. */
      noPowers?: boolean
      /**
       * La réserve : « solo » par défaut. Un mode de la réserve se joue sans
       * pouvoir et sans progression — son score ne vit qu'à l'écran.
       */
      mode?: GameMode
      /** Une tentative du défi du moment : la partie de tous, sans pouvoir ni mémoire des questions passées. */
      weekly?: boolean
    }
  /** The countdown traded a category: same seed, new lineup, a judge that knows the incoming dictionary. */
  | { type: 'swapped'; judge: Judge; categoryIds: readonly string[]; reserve: readonly string[] }
  /** `barred`: the bonus cards this player is never dealt (`barredBonuses`). */
  /** `bonuses` false: every level pays a power or a category (`Host.levelBonuses`). */
  | { type: 'offer'; availableIds: readonly string[]; seed: number; barred?: readonly BonusId[]; bonuses?: boolean }
  | { type: 'choose'; categoryId: string }
  | { type: 'choose-bonus'; bonusId: string }
  | { type: 'choose-power'; powerId: string }
  | { type: 'grant-power'; powerId: PowerId }
  | { type: 'equip'; slot: number; powerId: PowerId | null }
  /** The pre-run loadout: a tap takes a power up or puts it down. */
  | { type: 'wear'; powerId: PowerId }
  | { type: 'start' }
  /** Le retard commence : la question à l'écran part sans réponse et le chrono démarre. */
  | { type: 'arm' }
  /** Le retard : revoir la question à remplir coûte des secondes. */
  | { type: 'recall' }
  | { type: 'load-failed'; message: string }
  | { type: 'type'; draft: string }
  /** `at`: the run clock in seconds, which the rules do not keep themselves. */
  | { type: 'submit'; at: number; auto?: boolean }
  /** Magie: the letter on screen is traded for another. */
  | { type: 'free-letter' }
  | { type: 'skip'; at: number }
  | { type: 'time-up'; at: number }
  | { type: 'propose'; proposal: Proposal }
  /** The last screen respelled a request still waiting, or took it back. */
  | { type: 'proposal-amended'; at: number; display: string }
  | { type: 'proposal-withdrawn'; at: number }
  | { type: 'rating-asked' }
/** The player opened the store page: no rating ask comes back. */
| { type: 'rating-done' }
  | { type: 'feedback-asked' }
  | { type: 'ban'; categoryId: string }
  | { type: 'unban'; categoryId: string }
  | { type: 'ban-intro-seen' }
  | { type: 'credit-reveals'; ids: readonly string[] }
  /** A hidden answer of the summary uncovered. */
  | { type: 'peek'; day: string }
  /** A rewarded ad watched through: one more reveal on `day`. */
  | { type: 'reveal-ad'; day: string }
  /** An ad between two runs that Premium spared. */
  | { type: 'plus-ad-skipped' }
  /** `at`: the wall clock, which the rules do not read themselves. */
  | { type: 'join-plus'; at: number }
  | { type: 'plus-thanked' }
  | { type: 'home' }

export function initialSession(profile: Profile): Session {
  return {
    phase: 'home',
    profile,
    judge: null,
    run: null,
    reserve: [],
    swapsLeft: 0,
    challengeId: null,
    poolId: null,
    poolCounts: false,
    weekly: false,
    draft: '',
    live: null,
    cheer: null,
    proposals: [],
    levelBefore: levelFor(profile.xp),
    profileBefore: profile,
    error: null,
  }
}

export function sessionReducer(session: Session, action: SessionAction): Session {
  switch (action.type) {
    case 'profile-loaded':
      return { ...session, profile: action.profile }

    case 'play':
      return { ...session, phase: 'loading', error: null }

    case 'ready': {
      const { challenge } = action
      const mode = action.mode ?? 'solo'
      // Un mode de la réserve ne se joue pas avec un pouvoir.
      const pool = action.pool ?? null
      // Une file joue les pouvoirs portés, sauf ceux qui changeraient la liste
      // des couples que tous tirent de sa graine (0155).
      const worn = equippedPowers(session.profile)
      const powers = action.noPowers || !countsForProgress(mode) ? [] : challenge ? challenge.powers : pool ? worn.filter((id) => !BARRED_POWERS.includes(id)) : worn
      // A challenge avoids nothing: every player's draw must follow the seed alone.
      const shared = Boolean(challenge) || Boolean(pool) || action.weekly === true
      const avoid = shared ? [] : session.profile.lastPrompts
      // Un mode de la réserve ne compte pour rien : la mémoire du Professeur
      // ne s'y joue ni ne s'y consomme.
      const learn = countsForProgress(mode) && !action.weekly
      return {
        ...session,
        phase: 'countdown',
        judge: action.judge,
        // Une partie partagée ne lit jamais les réglages de l'appareil : son
        // instantané, sinon ceux par défaut, comme tous ceux qui la jouent.
        run: createRun({ seed: action.seed, mode, categoryIds: action.categoryIds, avoid, powers, taught: learn ? session.profile.professorWords : [], shared, bonusWeight: shared ? 1 : bonusWeight(action.categoryIds.length), tuning: shared ? (challenge?.tuning ?? DEFAULT_RUN_TUNING) : runTuning() }, action.judge),
        reserve: shared || !countsForProgress(mode) ? [] : action.reserve,
        swapsLeft: !challenge && powers.includes('permutation') ? (POWER_CHARGES.permutation ?? 0) : 0,
        challengeId: challenge?.id ?? null,
        poolId: pool?.id ?? null,
        poolCounts: pool?.counts === true,
        weekly: action.weekly === true,
        levelBefore: levelFor(session.profile.xp),
        profileBefore: session.profile,
        draft: '',
        live: null,
        cheer: null,
        proposals: [],
      }
    }

    case 'swapped': {
      if (session.phase !== 'countdown' || !session.run || session.swapsLeft <= 0) return session
      const { seed, avoid, powers } = session.run
      return {
        ...session,
        judge: action.judge,
        run: markPowerUsed(createRun({ seed, categoryIds: action.categoryIds, avoid, powers, taught: session.run.taught, bonusWeight: session.run.bonusWeight, tuning: session.run.tuning }, action.judge), 'permutation'),
        reserve: action.reserve,
        swapsLeft: session.swapsLeft - 1,
      }
    }

    case 'offer': {
      const barred = action.barred ?? []
      const bonuses = action.bonuses ?? true
      const profile = dealBonusOffer(
        dealPowerOffer(dealOffer(session.profile, action.availableIds, action.seed, barred, bonuses), action.seed),
        action.seed,
        barred,
        bonuses,
      )
      return profile === session.profile ? session : { ...session, profile }
    }

    case 'choose': {
      const profile = chooseCategory(session.profile, action.categoryId)
      return profile === session.profile ? session : { ...session, profile }
    }

    case 'choose-bonus': {
      const profile = chooseBonus(session.profile, action.bonusId)
      return profile === session.profile ? session : { ...session, profile }
    }

    case 'choose-power': {
      const profile = choosePower(session.profile, action.powerId)
      return profile === session.profile ? session : { ...session, profile }
    }

    case 'grant-power': {
      const profile = grantPower(session.profile, action.powerId)
      return profile === session.profile ? session : { ...session, profile }
    }

    case 'feedback-asked':
      return withProfile(session, markFeedbackAsked(session.profile))
    case 'ban':
      return withProfile(session, ban(session.profile, ownedCategoryIds(session.profile), action.categoryId))
    case 'unban':
      return withProfile(session, unban(session.profile, action.categoryId))
    case 'ban-intro-seen':
      return withProfile(session, markBanIntroSeen(session.profile))
    case 'peek':
      return withProfile(
        session,
        isPlus(session.profile) ? countPlusReveal(session.profile, action.day) : spendReveal(session.profile, action.day),
      )
    case 'credit-reveals': {
      const next = creditRevealGifts(session.profile, action.ids)
      return next === session.profile ? session : withProfile(session, next)
    }
    case 'reveal-ad':
      return withProfile(session, grantRevealAd(session.profile, action.day))
    case 'plus-ad-skipped':
      return withProfile(session, countPlusAdSkipped(session.profile))
    case 'join-plus':
      return withProfile(session, joinPlus(session.profile, action.at))
    case 'plus-thanked':
      return withProfile(session, markPlusThanked(session.profile))

    case 'rating-done': {
const profile = markRatingDone(session.profile)
return profile === session.profile ? session : { ...session, profile }
}

case 'rating-asked': {
      const profile = markRatingAsked(session.profile)
      return profile === session.profile ? session : { ...session, profile }
    }

    case 'wear':
      return withProfile(session, wearOrDrop(session.profile, action.powerId))

    case 'equip': {
      const profile = equipPower(session.profile, action.slot, action.powerId)
      return profile === session.profile ? session : { ...session, profile }
    }

    case 'start':
      return session.phase === 'countdown' ? { ...session, phase: 'playing' } : session

    case 'arm': {
      if (!session.run || !session.judge) return session
      // Le champ est passé au domaine : du texte dedans ne lance pas le chrono.
      const run = arm(session.run, session.judge, session.draft)
      return run === session.run ? session : { ...session, run, draft: '', live: null, cheer: null }
    }

    case 'recall': {
      if (!session.run) return session
      const run = recall(session.run)
      return run === session.run ? session : { ...session, run }
    }

    case 'load-failed':
      return { ...session, phase: 'home', error: action.message }

    case 'type': {
      if (!session.run || !session.judge) return session
      const live = inspect(session.run, action.draft, session.judge)
      // Le Joker se reconnaît à la frappe : il écrit son mot tout de suite,
      // sans attendre la validation.
      if (live.kind === 'spell' && live.spell === 'joker') {
        const cast = submit(session.run, action.draft, session.judge, session.run.promptAt)
        if (cast.run !== session.run) {
          const draft = capitalized(cast.run.joker?.display ?? '')
          return { ...session, run: cast.run, draft, live: draft ? inspect(cast.run, draft, session.judge) : null, cheer: null }
        }
      }
      return {
        ...session,
        draft: action.draft,
        live,
      }
    }

    case 'submit': {
      if (!session.run || !session.judge) return session
      const played = submit(session.run, session.draft, session.judge, action.at)
      if (played.verdict.kind === 'spell') {
        if (played.run === session.run) return session
        // The Joker's word lands in the field, judged like any other draft.
        const draft = played.verdict.spell === 'joker' ? capitalized(played.run.joker?.display ?? '') : ''
        return { ...session, run: played.run, draft, live: draft ? inspect(played.run, draft, session.judge) : null, cheer: null }
      }
      if (played.verdict.kind !== 'accepted' || !played.verdict.found) return session

      const found = played.verdict.found
      return {
        ...session,
        run: played.run,
        draft: '',
        live: null,
        cheer: {
          display: found.display,
          points: found.points,
          tier: found.tier,
          approximate: found.approximate,
          edits: found.edits,
          joker: found.joker,
          taught: found.taught,
          boost: found.boost,
          auto: action.auto === true,
        },
      }
    }

    case 'free-letter': {
      if (session.phase !== 'playing' || !session.run || !session.judge) return session
      const run = freeLetter(session.run)
      // Le mot déjà tapé reste : refusé pour sa lettre, il peut maintenant passer.
      return run === session.run ? session : { ...session, run, live: inspect(run, session.draft, session.judge) }
    }

    case 'skip': {
      if (!session.run || !session.judge) return session
      return { ...session, run: skipPrompt(session.run, session.judge, action.at), draft: '', live: null, cheer: null }
    }

    case 'time-up': {
      if (!session.run) return session
      // A correct word still in the field when the clock runs out counts: the
      // player wrote it in time, only the tap on "valider" came too late.
      const run = session.judge ? submit(session.run, session.draft, session.judge, action.at).run : session.run
      return {
        ...session,
        phase: 'over',
        run,
        draft: '',
        live: null,
        // Un mode de la réserve ne compte pour rien : ni XP, ni record, ni
        // historique — son score ne vit qu'à l'écran.
        profile: professorLearned(session, run, !countsForProgress(run.mode) || session.weekly
          ? session.profile
          : (session.challengeId ? applyChallengeRun : session.poolId ? applyPoolRun(session.poolCounts) : applyRun)(plusRunCounted(session, run), {
              score: run.score,
              words: run.found.map((found) => found.word),
              bestCombo: run.bestCombo,
              prompts: run.dealt,
              // Ce que la partie seule sait mesurer — mot le plus long, frappe la
              // plus vive, sans-faute, pouvoirs et catégories — se lit ici, une
              // fois, plutôt que d'être recopié dans chaque écran de bilan.
              ...runMilestones(run),
            })),
      }
    }

    case 'propose': {
      const word = normalizeWord(action.proposal.word)
      if (word === '' || session.proposals.some((proposal) => normalizeWord(proposal.word) === word)) return session
      return { ...session, proposals: [...session.proposals, action.proposal] }
    }

    case 'proposal-amended': {
      const at = session.proposals.findIndex((proposal) => proposal.at === action.at)
      if (at < 0) return session
      return {
        ...session,
        proposals: session.proposals.map((proposal, index) =>
          index === at ? { ...proposal, word: action.display } : proposal,
        ),
      }
    }

    case 'proposal-withdrawn':
      return { ...session, proposals: session.proposals.filter((proposal) => proposal.at !== action.at) }

    case 'home':
      return { ...session, phase: 'home', weekly: false, run: null, draft: '', live: null, cheer: null, proposals: [] }
  }
}

/**
 * The runs the server's « best run » boards count (`pushRun`): a solo run, or a
 * pool's grid played for the first time. A host's own board is sent these
 * alone, so that both rank the same scores: the challenge of the moment, a
 * challenge between friends and a grid played again have boards of their own.
 */
export function ranksOnBoards(session: Session): boolean {
  if (!session.run || !countsForProgress(session.run.mode) || session.weekly || session.challengeId) return false
  return !session.poolId || session.poolCounts
}

/** Ce que la partie qui vient de finir apprend du Professeur, une fois le barème appliqué. */
function professorLearned(session: Session, run: Run, profile: Profile): Profile {
  return session.judge ? learnFromProfessor(profile, run, session.judge) : profile
}

/** A solo run is what shows Premium's filters and previews at work: a challenge deals its own categories. */
function plusRunCounted(session: Session, run: Run): Profile {
  if (session.challengeId || session.poolId) return session.profile
  const premieres = premiereCategoryIds()
  return countPlusRun(session.profile, {
    filtersActive: bannedOf(session.profile, ownedCategoryIds(session.profile)).length,
    premiereDealt: run.categoryIds.some((id) => premieres.includes(id)),
  })
}

function withProfile(session: Session, profile: Profile): Session {
  return profile === session.profile ? session : { ...session, profile }
}
