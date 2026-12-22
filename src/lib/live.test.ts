import { describe, expect, it } from 'vitest'
import { channelOf, liveTransport, pollingTransport, realtimeTransport, retryDelay, ringOf, type LiveRing, type LiveSocket, type PollClock } from './live'

/** Une horloge à la main : les battements partent quand le test le dit. */
function fakeClock() {
  let hidden = false
  let next = 0
  const timers = new Map<number, { tick: () => void; ms: number }>()
  const clock: PollClock = {
    hidden: () => hidden,
    setInterval: (tick, ms) => {
      next += 1
      timers.set(next, { tick, ms })
      return next
    },
    clearInterval: (handle) => void timers.delete(handle as number),
  }
  return {
    clock,
    timers,
    hide: (value: boolean) => (hidden = value),
    beat: () => [...timers.values()].forEach((timer) => timer.tick()),
  }
}

describe('pollingTransport', () => {
  it('wakes the screen at the cadence it asks for, and only then', () => {
    const fake = fakeClock()
    let woken = 0
    pollingTransport(fake.clock).watch({ kind: 'duelTable', table: 't1' }, () => woken++, { every: 450 })
    expect([...fake.timers.values()].map((timer) => timer.ms)).toEqual([450])
    expect(woken).toBe(0)
    fake.beat()
    fake.beat()
    expect(woken).toBe(2)
  })

  it('stays quiet while the page is hidden', () => {
    const fake = fakeClock()
    let woken = 0
    pollingTransport(fake.clock).watch({ kind: 'duelInvites' }, () => woken++, { every: 15_000 })
    fake.hide(true)
    fake.beat()
    expect(woken).toBe(0)
    fake.hide(false)
    fake.beat()
    expect(woken).toBe(1)
  })

  it('stops for good once unsubscribed, leaving the other watches running', () => {
    const fake = fakeClock()
    const transport = pollingTransport(fake.clock)
    const woken: string[] = []
    const stopTable = transport.watch({ kind: 'duelTable', table: 't1' }, () => woken.push('table'), { every: 450 })
    transport.watch({ kind: 'duelInvites' }, () => woken.push('invites'), { every: 15_000 })
    stopTable()
    fake.beat()
    expect(woken).toEqual(['invites'])
    expect(fake.timers.size).toBe(1)
  })
})

describe('channelOf', () => {
  it('names the channels the 0121 triggers broadcast on', () => {
    expect(channelOf({ kind: 'duelTable', table: 'abc' }, null)).toBe('duel:abc')
    expect(channelOf({ kind: 'duelInvites' }, 'me')).toBe('duel-invites:me')
    expect(channelOf({ kind: 'duelInvites' }, null)).toBeNull()
  })
})

describe('liveTransport', () => {
  it('polls unless the realtime feature is open', () => {
    expect(liveTransport().name).toBe('polling')
    expect(liveTransport(false).name).toBe('polling')
    expect(liveTransport(true).name).toBe('realtime')
  })
})

/** Une socket à la main : le test dit quand le canal s'abonne, tombe ou sonne. */
function fakeSocket() {
  const channels = new Map<string, { ring: (payload?: unknown) => void; up: (subscribed: boolean) => void }>()
  const socket: LiveSocket = {
    listen(channel, ring, up) {
      channels.set(channel, { ring, up })
      return () => void channels.delete(channel)
    },
  }
  return { socket, channels }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('realtimeTransport', () => {
  it('polls at the old cadence until subscribed, then stretches to the net and wakes once', async () => {
    const fake = fakeClock()
    const live = fakeSocket()
    let woken = 0
    realtimeTransport(async () => live.socket, async () => 'me', fake.clock).watch({ kind: 'duelTable', table: 't1' }, () => woken++, { every: 450, net: 1000 })
    expect([...fake.timers.values()].map((timer) => timer.ms)).toEqual([450])
    await settle()
    expect([...live.channels.keys()]).toEqual(['duel:t1'])
    live.channels.get('duel:t1')!.up(true)
    expect([...fake.timers.values()].map((timer) => timer.ms)).toEqual([1000])
    expect(woken).toBe(1)
    live.channels.get('duel:t1')!.ring()
    expect(woken).toBe(2)
  })

  it('falls back to the old cadence when the channel drops', async () => {
    const fake = fakeClock()
    const live = fakeSocket()
    realtimeTransport(async () => live.socket, async () => 'me', fake.clock).watch({ kind: 'duelInvites' }, () => {}, { every: 15_000, net: 60_000 })
    await settle()
    const channel = live.channels.get('duel-invites:me')!
    channel.up(true)
    expect([...fake.timers.values()].map((timer) => timer.ms)).toEqual([60_000])
    channel.up(false)
    expect([...fake.timers.values()].map((timer) => timer.ms)).toEqual([15_000])
  })

  it('never stretches below the polling cadence, and stays polling without a socket', async () => {
    const fake = fakeClock()
    let woken = 0
    realtimeTransport(async () => null, async () => 'me', fake.clock).watch({ kind: 'duelTable', table: 't1' }, () => woken++, { every: 2500, net: 1000 })
    await settle()
    expect([...fake.timers.values()].map((timer) => timer.ms)).toEqual([2500])
    fake.beat()
    expect(woken).toBe(1)
  })

  it('ignores rings while hidden and leaves the channel once unsubscribed', async () => {
    const fake = fakeClock()
    const live = fakeSocket()
    let woken = 0
    const stop = realtimeTransport(async () => live.socket, async () => 'me', fake.clock).watch({ kind: 'duelTable', table: 't1' }, () => woken++, { every: 450 })
    await settle()
    fake.hide(true)
    live.channels.get('duel:t1')!.ring()
    expect(woken).toBe(0)
    fake.hide(false)
    stop()
    expect(live.channels.size).toBe(0)
    expect(fake.timers.size).toBe(0)
  })

  it('does not subscribe a watch stopped before the socket came', async () => {
    const fake = fakeClock()
    const live = fakeSocket()
    const stop = realtimeTransport(async () => live.socket, async () => 'me', fake.clock).watch({ kind: 'duelTable', table: 't1' }, () => {}, { every: 450 })
    stop()
    await settle()
    expect(live.channels.size).toBe(0)
    expect(fake.timers.size).toBe(0)
  })

  it('passes on the number a ring carries, and nothing for its own nudges', async () => {
    const fake = fakeClock()
    const live = fakeSocket()
    const rings: (LiveRing | undefined)[] = []
    realtimeTransport(async () => live.socket, async () => 'me', fake.clock).watch({ kind: 'duelTable', table: 't1' }, (ring) => rings.push(ring), { every: 450, net: 3000 })
    await settle()
    const channel = live.channels.get('duel:t1')!
    channel.up(true)
    channel.ring({ seq: 12 })
    channel.ring({})
    fake.beat()
    expect(rings).toEqual([undefined, { seq: 12 }, {}, undefined])
  })

  it('beats only while the net is stretched, and never hidden', async () => {
    const fake = fakeClock()
    const live = fakeSocket()
    let beats = 0
    realtimeTransport(async () => live.socket, async () => 'me', fake.clock).watch({ kind: 'duelTable', table: 't1' }, () => {}, {
      every: 450,
      net: 3000,
      beat: { run: () => beats++, every: 2000 },
    })
    await settle()
    expect([...fake.timers.values()].map((timer) => timer.ms)).toEqual([450])
    const channel = live.channels.get('duel:t1')!
    channel.up(true)
    expect([...fake.timers.values()].map((timer) => timer.ms).sort()).toEqual([2000, 3000])
    fake.beat()
    expect(beats).toBe(1)
    fake.hide(true)
    fake.beat()
    expect(beats).toBe(1)
    fake.hide(false)
    channel.up(false)
    expect([...fake.timers.values()].map((timer) => timer.ms)).toEqual([450])
  })

  it('does not beat when the net is no longer than the poll', async () => {
    const fake = fakeClock()
    const live = fakeSocket()
    realtimeTransport(async () => live.socket, async () => 'me', fake.clock).watch({ kind: 'duelTable', table: 't1' }, () => {}, {
      every: 2500,
      net: 2500,
      beat: { run: () => {}, every: 2000 },
    })
    await settle()
    live.channels.get('duel:t1')!.up(true)
    expect([...fake.timers.values()].map((timer) => timer.ms)).toEqual([2500])
  })
})

describe('ringOf', () => {
  it('reads a whole, non-negative seq and ignores anything else', () => {
    expect(ringOf({ seq: 7 })).toEqual({ seq: 7 })
    expect(ringOf({ seq: 0 })).toEqual({ seq: 0 })
    expect(ringOf({ seq: '7' })).toEqual({})
    expect(ringOf({ seq: 1.5 })).toEqual({})
    expect(ringOf(null)).toEqual({})
    expect(ringOf({})).toEqual({})
  })
})

describe('retryDelay', () => {
  it('waits twice as long at each silence, up to five seconds', () => {
    expect([0, 1, 2, 3, 4, 5, 60].map((failures) => retryDelay(failures, 0.5))).toEqual([0, 500, 1000, 2000, 4000, 5000, 5000])
  })
  it('spreads the tables around that wait', () => {
    expect(retryDelay(2, 0)).toBe(750)
    expect(retryDelay(2, 1)).toBe(1250)
  })
})
