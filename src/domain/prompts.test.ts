import { describe, expect, it } from 'vitest'
import { baselinePass, PULL_EVIDENCE, promptSuccess, SUCCESS_FLOOR, SUCCESS_POWER, SUCCESS_POWER_MIN, successPower, successWeight } from './prompts'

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

describe('successPower', () => {
  it('relâche la puissance d’un demi-cran toutes les cinq questions réussies, jusqu’au poids droit', () => {
    expect(successPower(0)).toBe(SUCCESS_POWER)
    expect(successPower(4)).toBe(SUCCESS_POWER)
    expect(successPower(5)).toBe(2.5)
    expect(successPower(14)).toBe(2)
    expect(successPower(20)).toBe(SUCCESS_POWER_MIN)
    expect(successPower(500)).toBe(SUCCESS_POWER_MIN)
  })

  it('rend peu à peu sa place à un couple difficile', () => {
    const share = (power: number) => successWeight(0.2, power) / successWeight(0.8, power)
    expect(share(successPower(20))).toBeGreaterThan(share(successPower(10)))
    expect(share(successPower(10))).toBeGreaterThan(share(successPower(0)))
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
