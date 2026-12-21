import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { capitalized, initialOf } from '../domain/text'
import { useT } from '../i18n'
import { holdMusic, sound } from '../lib/sound'
import { HOUSE_BOTS, type Seat } from '../state/duel'
import { Avatar } from './Avatar'
import { LetterMark } from './bauhaus'
import { CategoryIcon } from './CategoryIcon'
import { categoryMotif, onTint } from './motifs'

/**
 * Les règles du duel, montrées en trois temps : le vote, la même partie, la
 * course des scores.
 * Chaque temps est une saynète qui tourne en boucle dans un cadre, et le bouton
 * du bas passe au suivant. Une saynète ne garde que ce qui porte la règle — des
 * avatars, des tuiles, une lettre —, jamais un nom ni un libellé : le cadre
 * reste lisible à 375 px comme sur un écran large. La musique se tait le temps
 * des règles (`holdMusic`), la démonstration n'ayant que ses propres sons.
 * Rien n'y est cliquable ; « Je joue » rend la main.
 */

/** Les trois temps du tuto, dans l'ordre : la puce du haut les numérote. */
const STEPS = 3
/** La table de la démonstration : moi et deux joueurs ordinateur, pas plus. */
const BOTS = HOUSE_BOTS.slice(0, 2)
/** Le vivier du vote ; les `KEPT` premières tuiles l'emportent. */
const POOL = ['couleurs', 'pays', 'animaux', 'metiers', 'fruits-legumes'] as const
const KEPT = 3
/** La catégorie jouée dans la deuxième saynète. */
const PLAYED = POOL[0]

/** Une image d'une saynète : ce qu'elle montre pendant `ms`, et son bruit. */
interface Beat {
  ms: number
  cue?: () => void
}

interface VoteBeat extends Beat {
  /** Les voix posées, par tuile du vivier : la place de chaque votant. */
  votes: readonly (readonly number[])[]
  /** Le vote est clos : les tuiles gardées s'allument. */
  closed?: boolean
}

/** 1 — le vote : les voix tombent en même temps, les plus votées restent. */
const VOTE_BEATS: readonly VoteBeat[] = [
  { ms: 420, votes: [[], [], [], [], []] },
  { ms: 380, cue: () => sound.tile('marimba', 3), votes: [[0], [], [1], [], []] },
  { ms: 380, cue: () => sound.tile('marimba', 4), votes: [[0, 2], [1], [1], [], []] },
  { ms: 380, cue: () => sound.tile('marimba', 5), votes: [[0, 2], [1, 2], [1, 0], [], []] },
  { ms: 1300, cue: () => sound.news(), votes: [[0, 2], [1, 2], [1, 0], [], []], closed: true },
]

interface SameBeat extends Beat {
  /** La part du mot que chaque place a écrite, de 0 à 1. */
  typed: readonly number[]
}

/** 2 — la même partie : le même couple chez tous, chacun à son rythme. */
const SAME_BEATS: readonly SameBeat[] = [
  { ms: 360, cue: () => sound.tile('glass', 4), typed: [0, 0, 0] },
  { ms: 260, cue: () => sound.key(), typed: [0.4, 0.2, 0] },
  { ms: 260, cue: () => sound.key(), typed: [0.8, 0.4, 0.3] },
  { ms: 520, cue: () => sound.recognized(), typed: [1, 0.7, 0.5] },
  { ms: 520, cue: () => sound.recognized(), typed: [1, 1, 0.8] },
  { ms: 900, cue: () => sound.recognized(), typed: [1, 1, 1] },
]

interface RaceBeat extends Beat {
  scores: readonly number[]
  winner?: number
}

/** 3 — la course : les scores montent ensemble, le plus haut gagne. */
const RACE_BEATS: readonly RaceBeat[] = [
  { ms: 400, scores: [0, 0, 0] },
  { ms: 420, cue: () => sound.tile('glass', 3), scores: [40, 25, 30] },
  { ms: 420, cue: () => sound.tile('glass', 4), scores: [70, 65, 45] },
  { ms: 420, cue: () => sound.tile('glass', 5), scores: [120, 85, 90] },
  { ms: 1500, cue: () => sound.crowned(true), scores: [150, 105, 95], winner: 0 },
]
const RACE_TOP = 160

/** Rejoue les images d'une saynète en boucle : chacune tient son temps. */
function useScene<F extends Beat>(beats: readonly F[]): F {
  const [at, setAt] = useState(0)
  const frame = beats[at % beats.length]!
  // Le bruit d'une image se joue une fois : un rendu de plus ne le répète pas.
  const heard = useRef<F | null>(null)
  useEffect(() => {
    if (heard.current !== frame) {
      heard.current = frame
      frame.cue?.()
    }
    const timer = setTimeout(() => setAt((current) => (current + 1) % beats.length), frame.ms)
    return () => clearTimeout(timer)
  }, [frame, beats])
  return frame
}

const paint = (id: string): CSSProperties => {
  const tint = categoryMotif(id).tint
  return { background: `var(--${tint})`, color: `var(--${onTint(tint)})` }
}
const SEAT_TINTS = ['yellow', 'blue', 'red'] as const

/** 1 — le vote : chaque place pose ses voix, les tuiles les plus votées s'allument. */
function VoteScene() {
  const frame = useScene(VOTE_BEATS)
  return (
    <ol className="demo-pool">
      {POOL.map((id, index) => {
        const kept = frame.closed && index < KEPT
        const voters = frame.votes[index] ?? []
        return (
          <li key={id} className={`demo-pool__tile${kept ? ' demo-pool__tile--taken' : ''}`} style={kept || !frame.closed ? paint(id) : undefined}>
            <CategoryIcon categoryId={id} tint={onTint(categoryMotif(id).tint)} className="demo-pool__icon" />
            <span className="demo-votes">
              {voters.map((seat) => (
                <i key={seat} style={{ background: `var(--${SEAT_TINTS[seat]})` }} />
              ))}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** 2 — la même partie : le même couple devant chaque place, chacune à son rythme. */
function SameScene({ seats, answer }: { seats: readonly Seat[]; answer: string }) {
  const frame = useScene(SAME_BEATS)
  const letter = initialOf(answer)
  return (
    <ol className="demo-same">
      {seats.map((seat, index) => {
        const part = frame.typed[index] ?? 0
        const typed = answer.slice(0, Math.max(part > 0 ? 1 : 0, Math.round(answer.length * part)))
        const solved = part >= 1
        return (
          <li key={seat.id} className="demo-same__row">
            <Avatar choice={seat.avatar} size="sm" />
            <LetterMark letter={letter} motif={categoryMotif(PLAYED)} size="sm" />
            <span className={`demo-word${solved ? ' demo-word--valid' : ''}`}>
              {typed}
              {solved ? null : <span className="demo-caret" aria-hidden="true" />}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** 3 — la course : les scores de la table montent ensemble, le plus haut gagne. */
function RaceScene({ seats }: { seats: readonly Seat[] }) {
  const frame = useScene(RACE_BEATS)
  return (
    <ol className="demo-strip">
      {seats.map((seat, index) => {
        const won = frame.winner === index
        const score = frame.scores[index] ?? 0
        return (
          <li key={seat.id} className={`demo-slot${won ? ' demo-slot--win' : ''}`}>
            <Avatar choice={seat.avatar} size="sm" />
            <span className="demo-slot__bar" aria-hidden="true">
              <i style={{ transform: `scaleX(${Math.min(1, score / RACE_TOP)})` } as CSSProperties} />
            </span>
            <span className="demo-slot__clock">{won ? '✓' : score}</span>
          </li>
        )
      })}
    </ol>
  )
}

interface DuelTutorialProps {
  /** Ma place, telle que le salon la pose : mon avatar vient de l'appareil. */
  me: Seat
  /** Le tuto refermé : les règles sont lues, la partie peut commencer. */
  onDone(): void
}

/**
 * Les règles du duel : trois saynètes qui tournent en boucle, avec les vraies
 * figures du jeu. Le salon rouvre la feuille par « Revoir les règles ».
 */
export function DuelTutorial({ me, onDone }: DuelTutorialProps) {
  const t = useT()
  const [step, setStep] = useState(0)
  // La musique se retire le temps des règles et revient à la table : la
  // démonstration n'a que les sons de ses propres gestes.
  useEffect(() => {
    holdMusic(true)
    return () => holdMusic(false)
  }, [])
  const seats: readonly Seat[] = [
    { id: me.id, name: me.name, avatar: me.avatar, bot: false, owned: 7, ready: true },
    ...BOTS.map((bot) => ({
      id: bot.id,
      name: bot.name,
      avatar: bot.avatar,
      bot: true,
      trait: bot.trait,
      owned: 7,
      ready: true,
    })),
  ]
  const answer = capitalized(t.colours.rouge ?? '')
  const [title, text] = t.duelSync.tutorial[step] ?? ['', '']
  const last = step === STEPS - 1
  const leave = (): void => {
    sound.go()
    onDone()
  }

  return (
    <div className="sheet duel-rules">
      <div className="spread">
        <p className="eyebrow">
          {t.duel.tutorial.label} · {t.duel.tutorial.stepLabel(step + 1, STEPS)}
        </p>
        <button type="button" className="btn btn--quiet btn--muted" onClick={leave}>
          {t.duel.tutorial.skip}
        </button>
      </div>

      <div className="demo-stage" key={step} aria-hidden="true">
        {step === 0 ? <VoteScene /> : step === 1 ? <SameScene seats={seats} answer={answer} /> : <RaceScene seats={seats} />}
      </div>

      <h1 className="duel-title" key={`title-${title}`}>
        {title}
      </h1>
      <p className="note demo-text" key={`text-${step}`}>
        {text}
      </p>

      <button
        type="button"
        className="btn btn--play btn--block duel-cta"
        onClick={
          last
            ? leave
            : () => {
                sound.pop()
                setStep(step + 1)
              }
        }
      >
        {last ? t.duel.tutorial.start : t.duel.tutorial.next}
      </button>
    </div>
  )
}
