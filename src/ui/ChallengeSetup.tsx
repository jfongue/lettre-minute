import { MAX_CATEGORIES_PER_RUN } from '../domain/unlocks'
import { categoryText, useT } from '../i18n'
import { CategoryIcon } from './CategoryIcon'
import { categoryMotif, onTint } from './motifs'

// As the server caps it (0017).
const CHALLENGE_NAME_MAX = 40

export interface ChallengeRules {
  categoryIds: readonly string[]
  /** Optional: an empty one leaves the challenge named after its owner. */
  name: string
}

interface ChallengeSetupProps {
  /** The owner's own categories that ship in the challenge's language. */
  owned: readonly string[]
  rules: ChallengeRules
  onRules(rules: ChallengeRules): void
}

/** Above the friends to invite: the challenge's name and which of one's categories it plays; never powers (0150). */
export function ChallengeSetup({ owned, rules, onRules }: ChallengeSetupProps) {
  const t = useT()
  const toggle = (id: string) => {
    const on = rules.categoryIds.includes(id)
    if (on && rules.categoryIds.length === 1) return
    if (!on && rules.categoryIds.length >= MAX_CATEGORIES_PER_RUN) return
    onRules({ ...rules, categoryIds: on ? rules.categoryIds.filter((other) => other !== id) : [...rules.categoryIds, id] })
  }
  return (
    <div className="challenge-setup">
      <label className="setup-name">
        <span className="section-title">{t.challenge.setupName}</span>
        <input
          type="text"
          value={rules.name}
          maxLength={CHALLENGE_NAME_MAX}
          placeholder={t.challenge.setupNamePlaceholder}
          enterKeyHint="done"
          onChange={(event) => onRules({ ...rules, name: event.target.value })}
        />
      </label>
      <div className="spread">
        <p className="section-title">{t.challenge.setupCategories}</p>
        <p className="note">
          {rules.categoryIds.length} / {Math.min(MAX_CATEGORIES_PER_RUN, owned.length)}
        </p>
      </div>
      <ul className="setup-categories">
        {owned.map((id) => {
          const on = rules.categoryIds.includes(id)
          const motif = categoryMotif(id)
          return (
            <li key={id}>
              <button
                type="button"
                className={`setup-category${on ? ' setup-category--on' : ''}`}
                aria-pressed={on}
                disabled={!on && rules.categoryIds.length >= MAX_CATEGORIES_PER_RUN}
                onClick={() => toggle(id)}
              >
                <span className="setup-category-mark" style={{ background: `var(--${motif.tint})` }} aria-hidden="true">
                  <CategoryIcon categoryId={id} tint={onTint(motif.tint)} />
                </span>
                {categoryText(t, id).label}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
