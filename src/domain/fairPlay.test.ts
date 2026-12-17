import { describe, expect, it } from 'vitest'
import { QUIET_WORDS, quietRun } from './fairPlay'

describe('quietRun', () => {
  it('lets the fastest honest runs through', () => {
    expect(quietRun(30)).toBe(false)
    expect(quietRun(QUIET_WORDS)).toBe(false)
  })

  it('catches a run no hand could type', () => {
    expect(quietRun(QUIET_WORDS + 1)).toBe(true)
    expect(quietRun(151)).toBe(true)
  })
})
