import { describe, expect, it } from 'vitest'
import { DuelCache, type Caller, type DuelBackend, type Reply } from './duelCache'

const HOST: Caller = { token: 'tok-host', sub: 'host', exp: 4_000_000_000 }
const GUEST: Caller = { token: 'tok-guest', sub: 'guest', exp: 4_000_000_000 }
const STRANGER: Caller = { token: 'tok-x', sub: 'x', exp: 4_000_000_000 }

/** A table as the server holds it, answering `duel_sync`, `duel_pulse` and `duel_seen` like the SQL does. */
function server() {
  const db = {
    status: 'playing',
    settled: false,
    ranked: false,
    seats: [
      { player: 'host', owned: 3, ready: true, seat: 0, left: false, kicked: false, seen: 100 },
      { player: 'guest', owned: 3, ready: true, seat: 1, left: false, kicked: false, seen: 100 },
    ],
    invites: [] as { player: string }[],
    moves: [] as { seq: number; seat: number; kind: string; payload: string; at: number }[],
    clock: 1000,
  }
  const calls: string[] = []
  const seated = (c: Caller) => db.seats.some((s) => s.player === c.sub)
  const table = () => ({ host: 'host', status: db.status, started_at: 50, rematch: null, public: false, ranked: db.ranked, settled: db.settled, voided: false })
  const backend: DuelBackend = {
    async sync(c, after) {
      calls.push(`sync:${c.sub}`)
      if (!seated(c)) return { status: 200, data: null }
      const seat = db.seats.find((s) => s.player === c.sub)!
      seat.seen = db.clock
      return {
        status: 200,
        data: {
          now: db.clock,
          table: { id: 't', lang: 'fr', ...table() },
          seats: db.seats.map((s) => ({ ...s, rating: 1000 })),
          invites: c.sub === 'host' ? db.invites : [],
          moves: db.moves.filter((m) => m.seq > after),
        },
      }
    },
    async pulse(c, after) {
      calls.push(`pulse:${c.sub}`)
      if (!seated(c)) return { status: 200, data: null }
      return {
        status: 200,
        data: {
          now: db.clock,
          table: table(),
          seats: db.seats.map((s) => ({ ...s })),
          invites: db.invites.length,
          move_count: db.moves.length,
          last_seq: db.moves.length ? db.moves[db.moves.length - 1].seq : 0,
          moves: db.moves.filter((m) => m.seq > after),
        },
      }
    },
    async seen(c) {
      calls.push(`seen:${c.sub}`)
      const seat = db.seats.find((s) => s.player === c.sub)
      if (seat) seat.seen = db.clock
      return { status: 200, data: null }
    },
  }
  const play = (kind: string, payload: string) => db.moves.push({ seq: db.moves.length + 1, seat: 0, kind, payload, at: db.clock })
  return { db, calls, backend, play }
}

function setup() {
  const s = server()
  let now = 1_000_000
  const later: Promise<unknown>[] = []
  const cache = new DuelCache(s.backend, () => now, undefined, (work) => later.push(work))
  const tick = (ms: number) => {
    now += ms
    s.db.clock += ms / 1000
  }
  return { ...s, cache, tick, later }
}

type Data = { now: number; seats: { player: string; seen: number }[]; invites: unknown[]; moves: { seq: number }[]; table: { status: string } }
const data = (reply: Reply) => (reply as { data: Data }).data

describe('DuelCache', () => {
  it('reads the table fully once, then serves every seated reader from its copy', async () => {
    const { cache, calls } = setup()
    expect(data(await cache.sync(HOST, 0)).table.status).toBe('playing')
    await cache.sync(HOST, 0)
    expect(calls).toEqual(['sync:host'])
    // Another token proves its seat by a pulse before being served.
    await cache.sync(GUEST, 0)
    await cache.sync(GUEST, 0)
    // The guest's presence, which his own duel_sync would have written.
    expect(calls).toEqual(['sync:host', 'pulse:guest', 'seen:guest'])
  })

  it('answers null to a token without a seat, as duel_sync does', async () => {
    const { cache } = setup()
    await cache.sync(HOST, 0)
    expect(await cache.sync(STRANGER, 0)).toEqual({ status: 200, data: null })
  })

  it('picks up a move by a pulse, and serves only the moves after the reader’s number', async () => {
    const { cache, calls, play, tick } = setup()
    await cache.sync(HOST, 0)
    play('pick', 'animaux')
    play('pick', 'pays')
    tick(300)
    expect(data(await cache.sync(HOST, 0)).moves.map((m) => m.seq)).toEqual([1, 2])
    expect(data(await cache.sync(HOST, 1)).moves.map((m) => m.seq)).toEqual([2])
    expect(calls).toEqual(['sync:host', 'pulse:host'])
  })

  it('pulses at once after a move passed through the façade', async () => {
    const { cache, play } = setup()
    await cache.sync(HOST, 0)
    play('word', 'chat')
    cache.invalidate(true)
    expect(data(await cache.sync(GUEST, 0)).moves).toHaveLength(1)
  })

  it('reads fully again when a seat, the status or the journal changes behind its back', async () => {
    const { cache, calls, db, tick } = setup()
    await cache.sync(HOST, 0)
    db.status = 'over'
    tick(300)
    expect(data(await cache.sync(HOST, 0)).table.status).toBe('over')
    expect(calls).toEqual(['sync:host', 'pulse:host', 'sync:host'])
  })

  it('reads fully when moves were deleted', async () => {
    const { cache, calls, play, db, tick } = setup()
    play('pick', 'animaux')
    await cache.sync(HOST, 0)
    db.moves = []
    tick(300)
    expect(data(await cache.sync(HOST, 0)).moves).toEqual([])
    expect(calls.at(-1)).toBe('sync:host')
  })

  it('shows invitations to the host alone', async () => {
    const { cache, db } = setup()
    db.invites = [{ player: 'friend' }]
    await cache.sync(GUEST, 0)
    expect(data(await cache.sync(GUEST, 0)).invites).toEqual([])
    expect(data(await cache.sync(HOST, 0)).invites).toEqual([{ player: 'friend' }])
  })

  it('notices a new invitation through the pulse', async () => {
    const { cache, db, tick } = setup()
    await cache.sync(HOST, 0)
    db.invites = [{ player: 'friend' }]
    tick(300)
    expect(data(await cache.sync(HOST, 0)).invites).toHaveLength(1)
  })

  it('reads fully every few seconds even when nothing seems to move', async () => {
    const { cache, calls, tick } = setup()
    await cache.sync(HOST, 0)
    tick(5000)
    await cache.sync(HOST, 0)
    expect(calls).toEqual(['sync:host', 'sync:host'])
  })

  it('keeps the server clock', async () => {
    const { cache, tick } = setup()
    expect(data(await cache.sync(HOST, 0)).now).toBeCloseTo(1000)
    tick(100)
    expect(data(await cache.sync(HOST, 0)).now).toBeCloseTo(1000.1)
  })

  it('writes a served reader’s presence as often as duel_sync did, and shows it at once', async () => {
    const { cache, calls, tick, later } = setup()
    await cache.sync(HOST, 0)
    await cache.sync(GUEST, 0)
    tick(200)
    await cache.sync(GUEST, 0)
    expect(calls.filter((c) => c.startsWith('seen'))).toEqual(['seen:guest'])
    tick(200)
    await cache.sync(GUEST, 0)
    expect(calls.filter((c) => c.startsWith('seen'))).toEqual(['seen:guest'])
    tick(2000)
    const read = data(await cache.sync(HOST, 0))
    await Promise.all(later)
    expect(read.seats.find((s) => s.player === 'host')!.seen).toBeCloseTo(1002.4)
    expect(read.seats.find((s) => s.player === 'guest')!.seen).toBeCloseTo(1000.4)
  })

  it('counts a beat as the presence it writes', async () => {
    const { cache, calls, tick } = setup()
    await cache.sync(HOST, 0)
    await cache.sync(GUEST, 0)
    tick(2500)
    const before = calls.length
    await cache.seen(GUEST)
    await cache.sync(GUEST, 0)
    expect(calls.slice(before).filter((c) => c === 'seen:guest')).toHaveLength(1)
  })

  it('falls back to shared full reads on a server without duel_pulse', async () => {
    const { cache, calls, backend, tick } = setup()
    backend.pulse = async () => ({ status: 404, text: '{"code":"PGRST202"}', contentType: 'application/json' })
    await cache.sync(HOST, 0)
    await cache.sync(GUEST, 0)
    tick(100)
    await cache.sync(GUEST, 0)
    tick(400)
    await cache.sync(HOST, 0)
    expect(calls).toEqual(['sync:host', 'sync:guest', 'sync:host'])
  })

  it('hands an error back as Supabase gave it', async () => {
    const { cache, backend } = setup()
    backend.sync = async () => ({ status: 503, text: 'busy', contentType: 'text/plain' })
    expect(await cache.sync(HOST, 0)).toEqual({ status: 503, text: 'busy', contentType: 'text/plain' })
  })

  it('sends an expired token to Supabase', async () => {
    const { cache, calls } = setup()
    await cache.sync({ ...HOST, exp: 1 }, 0)
    await cache.sync({ ...HOST, exp: 1 }, 0)
    expect(calls).toEqual(['sync:host', 'sync:host'])
  })

  it('shares one read between readers arriving together', async () => {
    const { cache, calls } = setup()
    await Promise.all([cache.sync(HOST, 0), cache.sync(HOST, 0), cache.sync(HOST, 0)])
    expect(calls).toEqual(['sync:host'])
  })

  it('reads a ranked table over but unsettled fully, so that duel_sync settles it', async () => {
    const { cache, calls, db, tick } = setup()
    db.ranked = true
    db.status = 'over'
    await cache.sync(HOST, 0)
    tick(300)
    await cache.sync(HOST, 0)
    tick(800)
    await cache.sync(HOST, 0)
    expect(calls).toEqual(['sync:host', 'pulse:host', 'sync:host'])
  })
})
