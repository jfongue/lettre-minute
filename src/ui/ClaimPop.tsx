import { useEffect, useRef, useState } from 'react'
import { categoryText, useT } from '../i18n'
import type { ClaimedWord, ModerationRewards } from '../lib/cloud'
import { sound } from '../lib/sound'
import { Burst } from './bauhaus'
import { CategoryIcon } from './CategoryIcon'
import { categoryMotif } from './motifs'
import { useBackDismiss } from './useBackDismiss'
import { reducedMotion, useCountUp } from './useCountUp'
import { VerdictMark } from './VerdictMark'

/** The beat at which the words come down: quick enough for fifty, slow enough to read five. */
const STEP_MS = 230
/** The card settles before the first word lands. */
const INTRO_MS = 520

/**
 * The XP of the votes the verdicts settled, collected word by word: each one
 * comes down with what became of it, the counter climbs with those the verdict
 * followed, and the last lands on confetti. A tap skips to the end; the XP is
 * already the player's, the pop-up only shows where it came from.
 */
export function ClaimPop({ rewards, onClose }: { rewards: ModerationRewards; onClose(): void }) {
  const t = useT()
  const c = t.moderation.claim
  const words = rewards.words ?? []
  const [shown, setShown] = useState(() => (reducedMotion() ? words.length : 0))
  const done = shown >= words.length
  const earned = done && words.length === 0 ? rewards.xp : words.slice(0, shown).reduce((sum, word) => sum + word.xp, 0)
  const before = useRef(0)
  const xp = useCountUp(earned, 260, before.current)
  const list = useRef<HTMLOListElement>(null)
  useBackDismiss(onClose)

  useEffect(() => {
    before.current = earned
  }, [earned])

  useEffect(() => {
    if (done) return
    const timer = setTimeout(() => setShown((at) => at + 1), shown === 0 ? INTRO_MS : STEP_MS)
    return () => clearTimeout(timer)
  }, [shown, done])

  // Each word sounds as it lands, the paid ones climbing the scale.
  useEffect(() => {
    if (shown === 0 || shown > words.length || reducedMotion()) return
    const word = words[shown - 1]!
    if (word.xp > 0) sound.found(word.agreed ? 2 : 0, words.slice(0, shown).filter((each) => each.xp > 0).length - 1)
    else sound.recognized()
    list.current?.lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [shown, words])

  useEffect(() => {
    if (done) sound.news()
  }, [done])

  return (
    <div className="offer-pop-layer" role="dialog" aria-modal="true" aria-labelledby="claim-title">
      <div className="offer-pop-scrim" onClick={done ? onClose : () => setShown(words.length)} />
      <div className={`offer-pop claim-pop${done ? ' is-done' : ''}`} onClick={done ? undefined : () => setShown(words.length)}>
        <span className="claim-pop-art" aria-hidden="true">
          <VerdictMark verdict="correct" />
          {done && <Burst />}
        </span>
        <h2 id="claim-title" className="offer-pop-title">
          {c.title}
        </h2>
        <p className="claim-pop-xp" aria-live="polite">
          {done && earned > 0 && <Burst />}+{xp}
          <small> XP</small>
        </p>
        <p className="note claim-pop-ratio">{c.followed(rewards.agreed, rewards.settled)}</p>

        {words.length > 0 && (
          <ol className="claim-words" ref={list}>
            {words.slice(0, shown).map((word, at) => (
              <ClaimRow key={at} word={word} />
            ))}
          </ol>
        )}
        {done && rewards.settled > words.length && (
          <p className="note">{c.others(rewards.settled - words.length)}</p>
        )}

        <button
          type="button"
          className={`btn btn--block claim-pop-collect${done ? '' : ' is-waiting'}`}
          onClick={(event) => {
            event.stopPropagation()
            if (done) onClose()
            else setShown(words.length)
          }}
        >
          {done ? c.collect(rewards.xp) : c.skip}
        </button>
      </div>
    </div>
  )
}

function ClaimRow({ word }: { word: ClaimedWord }) {
  const t = useT()
  const c = t.moderation.claim
  const motif = categoryMotif(word.categoryId)
  const status = c.status[word.kind][word.status]
  const chip = word.xp > 0 ? `+${word.xp}` : word.agreed ? c.capped : c.notFollowed
  return (
    <li className={`claim-word${word.xp > 0 ? ' is-paid' : word.agreed ? ' is-capped' : ' is-missed'}`}>
      <CategoryIcon categoryId={word.categoryId} tint={motif.tint} className="claim-word-icon" />
      <span className="claim-word-text">
        <strong>{word.display}</strong>
        <span className="note">
          {categoryText(t, word.categoryId).label} · {status}
        </span>
      </span>
      <span className="claim-word-chip">
        {word.xp > 0 ? <VerdictMark verdict="correct" /> : null}
        {chip}
      </span>
    </li>
  )
}
