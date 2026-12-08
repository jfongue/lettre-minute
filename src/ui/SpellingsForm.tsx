import { useRef, useState, type FormEvent } from 'react'
import { compactWord } from '../domain/text'
import { useT } from '../i18n'
import type { ReviewCard, SpellingsOutcome } from '../lib/cloud'
import { RespellField, respellValid } from './RespellField'
import { VerdictMark } from './VerdictMark'

/** As many as the server takes (0144): the word's own and five more. */
const MAX_SPELLINGS = 6

interface SpellingsFormProps {
  card: ReviewCard
  onBack(): void
  /** Sends every spelling, the word's own first; the vote follows when the server took them. */
  onConfirm(spellings: readonly string[]): Promise<SpellingsOutcome>
}

/**
 * Every spelling an addition would enter with: the first is the word, the
 * others its forms. Each stays on the letter the word was proposed for, and
 * two that read the same — accents, case and spaces aside — are one.
 */
export function SpellingsForm({ card, onBack, onConfirm }: SpellingsFormProps) {
  const t = useT()
  const s = t.moderation.screen
  const [drafts, setDrafts] = useState<{ key: number; value: string }[]>(() =>
    [card.display, ...card.spellings].map((value, key) => ({ key, value })),
  )
  const [refused, setRefused] = useState<Exclude<SpellingsOutcome, 'ok' | 'gone'> | null>(null)
  const [sending, setSending] = useState(false)
  const next = useRef(drafts.length)
  const fields = useRef(new Map<number, HTMLInputElement>())

  const compact = drafts.map((draft) => compactWord(draft.value))
  const doubled = compact.some((word, at) => word !== '' && compact.indexOf(word) !== at)
  const valid = !doubled && drafts.every((draft) => respellValid(draft.value, card.display))

  const change = (key: number, value: string) => {
    setRefused(null)
    setDrafts((before) => before.map((draft) => (draft.key === key ? { key, value } : draft)))
  }

  const drop = (key: number) => {
    setRefused(null)
    setDrafts((before) => before.filter((draft) => draft.key !== key))
  }

  const add = () => {
    const key = next.current++
    setDrafts((before) => [...before, { key, value: '' }])
    requestAnimationFrame(() => fields.current.get(key)?.focus())
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!valid || sending) return
    setSending(true)
    const outcome = await onConfirm(drafts.map((draft) => draft.value.trim()))
    setSending(false)
    if (outcome !== 'ok' && outcome !== 'gone') setRefused(outcome)
  }

  return (
    <form className="moderation-form spellings-form" onSubmit={submit}>
      <p className="note">{s.respellLabel}</p>
      <ul className="spellings">
        {drafts.map((draft, at) => (
          <li key={draft.key} className="spelling">
            <RespellField
              ref={(input) => {
                if (input) fields.current.set(draft.key, input)
                else fields.current.delete(draft.key)
              }}
              value={draft.value}
              onChange={(value) => change(draft.key, value)}
              original={card.display}
              aria-label={at === 0 ? s.mainSpelling : s.otherSpelling}
              autoComplete="off"
              autoFocus={at === 0}
              maxLength={60}
            />
            {drafts.length > 1 && (
              <button
                type="button"
                className="spelling-drop"
                onClick={() => drop(draft.key)}
                aria-label={s.dropSpelling(draft.value.trim() || '…')}
                title={s.dropSpelling(draft.value.trim() || '…')}
              >
                <VerdictMark verdict="incorrect" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {drafts.length < MAX_SPELLINGS && (
        <button type="button" className="btn btn--quiet spelling-add" onClick={add}>
          + {s.addSpelling}
        </button>
      )}
      {doubled && <p className="note note--warn">{s.spellingErrors.doubled}</p>}
      {refused && (
        <p className="note note--warn" role="alert">
          {s.spellingErrors[refused]}
        </p>
      )}
      <p className="note">{s.respellLead}</p>
      <div className="moderation-form-actions">
        <button type="button" className="btn btn--quiet btn--muted" onClick={onBack}>
          {s.back}
        </button>
        <button type="submit" className="btn btn--green" disabled={!valid || sending}>
          <VerdictMark verdict="correct" />
          {s.respellConfirm}
        </button>
      </div>
    </form>
  )
}
