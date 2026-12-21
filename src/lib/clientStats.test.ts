import { describe, expect, it } from 'vitest'
import { countStat, restoreStats, takeStats } from './clientStats'

describe('client stats', () => {
  it('hands over what was counted once, then starts again from nothing', () => {
    takeStats()
    countStat('m')
    countStat('m')
    countStat('ru')
    expect(takeStats()).toEqual({ m: 2, ru: 1 })
    expect(takeStats()).toBeNull()
  })

  it('never counts past a small cap, so a failing loop stays a small number', () => {
    takeStats()
    for (let i = 0; i < 500; i++) countStat('nf')
    expect(takeStats()).toEqual({ nf: 99 })
  })

  it('gives a run the server refused back to the next one', () => {
    takeStats()
    countStat('r')
    const kept = takeStats()
    countStat('r')
    restoreStats(kept)
    expect(takeStats()).toEqual({ r: 2 })
    restoreStats(null)
    expect(takeStats()).toBeNull()
  })
})
