import { describe, expect, it } from 'vitest'
import { baselinePass, PULL_EVIDENCE, promptSuccess, SUCCESS_FLOOR, successWeight } from './prompts'

describe('promptSuccess', () => {
  it('donne à un couple dont on ne sait rien la réussite de sa catégorie', () => {
    expect(promptSuccess(undefined, 0.3)).toBeCloseTo(0.7, 10)
    expect(promptSuccess({ dealt: 0, passed: 0 }, 0.3)).toBeCloseTo(0.7, 10)
  })

  it('suit la réussite d’un couple qui a beaucoup joué', () => {
    expect(promptSuccess({ dealt: 1380, passed: 1104 }, 0.27)).toBeCloseTo(0.2, 1)
    expect(promptSuccess({ dealt: 4690, passed: 422 }, 0.27)).toBeCloseTo(0.91, 1)
  })

  it('se méfie des petits nombres : trois parties ne font pas une réputation', () => {
    const few = promptSuccess({ dealt: 3, passed: 3 }, 0.3)

    expect(few).toBeCloseTo((PULL_EVIDENCE * 0.7) / (3 + PULL_EVIDENCE), 10)
    expect(few).toBeGreaterThan(0.5)
  })

  it('ne lit pas plus de passes que de tirages', () => {
    expect(promptSuccess({ dealt: 10, passed: 40 }, 0)).toBeCloseTo(PULL_EVIDENCE / 22, 10)
  })
})

describe('successWeight', () => {
  it('écarte vite un couple que les joueurs laissent vide, sans jamais l’enlever', () => {
    expect(successWeight(0.8) / successWeight(0.2)).toBeCloseTo(64, 6)
    expect(successWeight(0)).toBe(SUCCESS_FLOOR ** 3)
    expect(successWeight(0)).toBeGreaterThan(0)
  })
})

describe('baselinePass', () => {
  it('rend la part des tirages qu’une catégorie a laissés vides', () => {
    expect(baselinePass([{ dealt: 3, passed: 1 }, { dealt: 1, passed: 1 }])).toBe(0.5)
  })

  it('rend zéro plutôt qu’un faux zéro sans carnet', () => {
    expect(baselinePass([])).toBe(0)
    expect(baselinePass([undefined, { dealt: 0, passed: 0 }])).toBe(0)
  })
})
