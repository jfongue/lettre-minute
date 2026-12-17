/**
 * One duel table as the façade serves it: `duel_sync` read once in a while,
 * the cheap `duel_pulse` (0158) in between, and every seated player's
 * `duel_sync` answered from that copy. Pure — the clock and the calls to
 * Supabase are injected — so that `duelCache.test.ts` can play a table.
 *
 * What a client reads must stay what `duel_sync` would have answered:
 * - the copy is the server's, never rebuilt: any change the pulse cannot
 *   carry (a seat, the status, an invitation, a deleted move) asks for a
 *   full read;
 * - a token is served only once Supabase has answered it a seat at this
 *   table, through a full read or a pulse;
 * - invitations are the host's alone, as in `duel_sync`;
 * - `now` is the server's clock, carried by the offset of the last answer;
 * - presence: `duel_sync` refreshed the reader's `last_seen`, so a reader
 *   served from the copy has `duel_seen` called for him, as often as
 *   `duel_sync` wrote it, and sees his own read in `seen` at once.
 */

export type Reply = { status: 200; data: unknown } | { status: number; text: string; contentType: string }

export interface Caller {
  token: string
  sub: string
  /** Expiry of the token, in seconds. */
  exp: number
}

export interface DuelBackend {
  sync(caller: Caller, after: number): Promise<Reply>
  pulse(caller: Caller, after: number): Promise<Reply>
  seen(caller: Caller): Promise<Reply>
}

export interface DuelTiming {
  /** A pulse at most this often, per table, whoever reads. */
  pulseMs: number
  /** A full read at least this often: ratings, ranks and names move without a pulse noticing. */
  fullMs: number
  /** A ranked table over but not settled: `duel_sync` settles it, read fully this often. */
  settleMs: number
  /** Without `duel_pulse` on the server, the full read is shared this long. */
  fallbackMs: number
  /** `duel_sync` refreshed `last_seen` at most every two seconds. */
  seenMs: number
}

export const DEFAULT_TIMING: DuelTiming = { pulseMs: 250, fullMs: 5000, settleMs: 1000, fallbackMs: 400, seenMs: 2000 }

interface Move {
  seq: number
  [key: string]: unknown
}

interface Seat {
  player: string | null
  seen?: number | null
  left?: boolean
  kicked?: boolean
  [key: string]: unknown
}

interface TableInfo {
  host?: string
  status?: string
  ranked?: boolean
  settled?: boolean
  [key: string]: unknown
}

interface Snapshot {
  now: number
  table: TableInfo
  seats: Seat[]
  invites: unknown[]
  moves: Move[]
}

interface Pulse {
  now: number
  table: TableInfo
  seats: Seat[]
  invites: number
  move_count: number
  last_seq: number
  moves: Move[]
}

/** The table fields a pulse carries, compared with the full read's. */
const PULSE_TABLE = ['status', 'host', 'started_at', 'rematch', 'public', 'ranked', 'settled', 'voided'] as const
const PULSE_SEAT = ['player', 'owned', 'ready', 'seat', 'left', 'kicked'] as const

function isMissingFunction(reply: Reply): boolean {
  return reply.status === 404 && 'text' in reply && reply.text.includes('PGRST202')
}

export class DuelCache {
  private snap: Snapshot | null = null
  private snapAt = 0
  /** Server epoch minus local epoch, in seconds. */
  private offset = 0
  private checkedAt = 0
  private invitesFromHost = false
  private inviteCount: number | null = null
  private dirty: 'none' | 'moves' | 'full' = 'none'
  private pulseMissing = false
  private readonly members = new Map<string, number>()
  private readonly activity = new Map<string, number>()
  private readonly seenWritten = new Map<string, number>()
  private inflight: Promise<Reply | null> | null = null

  constructor(
    private readonly backend: DuelBackend,
    private readonly clock: () => number,
    private readonly timing: DuelTiming = DEFAULT_TIMING,
    /** Work the answer need not wait for: the Durable Object's `waitUntil`. */
    private readonly later: (work: Promise<unknown>) => void = (work) => void work.catch(() => {}),
  ) {}

  /** A write to the table passed through the façade: moves only, or anything else. */
  invalidate(movesOnly: boolean): void {
    this.dirty = movesOnly && this.dirty !== 'full' ? 'moves' : 'full'
  }

  /** The answer to `duel_sync(table, after)` for this caller. */
  async sync(caller: Caller, after: number): Promise<Reply> {
    const now = this.clock()
    // An expired token goes to Supabase, whose 401 makes the client refresh it.
    if (caller.exp * 1000 <= now) return this.backend.sync(caller, after)

    let fullByCaller = false
    for (let round = 0; round < 3; round++) {
      if (this.inflight) {
        await this.inflight.catch(() => null)
        continue
      }
      const need = this.need(caller)
      if (need === 'none') break
      const work = need === 'full' ? this.full(caller) : this.pulse(caller)
      this.inflight = work
      let outcome: Reply | null
      try {
        outcome = await work
      } finally {
        this.inflight = null
      }
      if (outcome) return outcome
      if (need === 'full') fullByCaller = true
    }
    if (!this.snap || !this.members.has(caller.token)) return this.backend.sync(caller, after)

    const at = this.clock()
    this.activity.set(caller.sub, at)
    if (!fullByCaller && at - (this.seenWritten.get(caller.sub) ?? 0) >= this.timing.seenMs) {
      this.seenWritten.set(caller.sub, at)
      this.later(this.backend.seen(caller))
    }
    return { status: 200, data: this.view(caller, after, at) }
  }

  /** A presence beat (`duel_seen`), passed on and remembered. */
  async seen(caller: Caller): Promise<Reply> {
    const reply = await this.backend.seen(caller)
    if (reply.status >= 200 && reply.status < 300) {
      const at = this.clock()
      this.seenWritten.set(caller.sub, at)
      if (this.members.has(caller.token)) this.activity.set(caller.sub, at)
    }
    return reply
  }

  private need(caller: Caller): 'none' | 'pulse' | 'full' {
    const now = this.clock()
    const snap = this.snap
    if (!snap || this.dirty === 'full') return 'full'
    if (now - this.snapAt >= this.timing.fullMs) return 'full'
    if (snap.table.host === caller.sub && !this.invitesFromHost) return 'full'
    const unsettled = snap.table.ranked === true && snap.table.settled !== true && (snap.table.status === 'over' || snap.table.status === 'closed')
    if (unsettled && now - this.snapAt >= this.timing.settleMs) return 'full'
    if (this.pulseMissing) {
      if (this.dirty === 'moves' || now - this.checkedAt >= this.timing.fallbackMs || !this.members.has(caller.token)) return 'full'
      return 'none'
    }
    if (this.dirty === 'moves' || now - this.checkedAt >= this.timing.pulseMs || !this.members.has(caller.token)) return 'pulse'
    return 'none'
  }

  /** A full `duel_sync`; resolves to a reply to hand back as is (error, or not seated), or null once the copy is fresh. */
  private async full(caller: Caller): Promise<Reply | null> {
    const t0 = this.clock()
    const reply = await this.backend.sync(caller, 0)
    const t1 = this.clock()
    if (reply.status !== 200 || !('data' in reply)) return reply
    if (!reply.data) return reply
    const snap = reply.data as Snapshot
    snap.moves = [...(snap.moves ?? [])].sort((a, b) => a.seq - b.seq)
    snap.seats = snap.seats ?? []
    snap.invites = snap.invites ?? []
    this.snap = snap
    this.snapAt = t1
    this.checkedAt = t1
    this.offset = Number(snap.now) - (t0 + t1) / 2000
    this.invitesFromHost = snap.table?.host === caller.sub
    if (this.invitesFromHost) this.inviteCount = snap.invites.length
    this.dirty = 'none'
    this.admit(caller, t1)
    // `duel_sync` wrote the caller's presence itself.
    this.seenWritten.set(caller.sub, t1)
    return null
  }

  private async pulse(caller: Caller): Promise<Reply | null> {
    const snap = this.snap!
    const lastSeq = snap.moves.length ? snap.moves[snap.moves.length - 1].seq : 0
    const t0 = this.clock()
    const reply = await this.backend.pulse(caller, lastSeq)
    const t1 = this.clock()
    if (isMissingFunction(reply)) {
      this.pulseMissing = true
      return this.full(caller)
    }
    if (reply.status !== 200 || !('data' in reply)) return reply
    if (!reply.data) return reply
    const pulse = reply.data as Pulse
    this.admit(caller, t1)

    // The pulse may have been read with a token whose owner the host is not:
    // only then is the count compared with the host's list.
    const invitesChanged =
      (this.inviteCount !== null && pulse.invites !== this.inviteCount) ||
      (this.invitesFromHost && pulse.invites !== snap.invites.length)
    this.inviteCount = pulse.invites
    const fresh = (pulse.moves ?? []).filter((m) => m.seq > lastSeq).sort((a, b) => a.seq - b.seq)
    const changed =
      invitesChanged ||
      PULSE_TABLE.some((key) => !same(pulse.table?.[key], snap.table[key])) ||
      !sameSeats(pulse.seats ?? [], snap.seats) ||
      pulse.last_seq < lastSeq ||
      pulse.move_count !== snap.moves.length + fresh.length
    if (changed) return this.full(caller)

    snap.moves.push(...fresh)
    for (const seat of pulse.seats ?? []) {
      const mine = snap.seats.find((s) => s.player === seat.player)
      if (mine) mine.seen = seat.seen
    }
    snap.now = Number(pulse.now)
    this.offset = Number(pulse.now) - (t0 + t1) / 2000
    this.checkedAt = t1
    if (this.dirty === 'moves') this.dirty = 'none'
    return null
  }

  private admit(caller: Caller, now: number): void {
    for (const [token, exp] of this.members) if (exp * 1000 <= now) this.members.delete(token)
    this.members.set(caller.token, caller.exp)
  }

  private view(caller: Caller, after: number, at: number): Snapshot {
    const snap = this.snap!
    const serverNow = at / 1000 + this.offset
    return {
      ...snap,
      now: serverNow,
      seats: snap.seats.map((seat) => {
        const read = seat.player ? this.activity.get(seat.player) : undefined
        if (read === undefined || seat.left || seat.kicked) return seat
        const seen = read / 1000 + this.offset
        return seat.seen === null || seat.seen === undefined || seen > seat.seen ? { ...seat, seen } : seat
      }),
      invites: snap.table.host === caller.sub ? snap.invites : [],
      moves: snap.moves.filter((m) => m.seq > after),
    }
  }
}

function same(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-6
  return (a ?? null) === (b ?? null)
}

function sameSeats(pulse: readonly Seat[], snap: readonly Seat[]): boolean {
  if (pulse.length !== snap.length) return false
  return pulse.every((seat, i) => PULSE_SEAT.every((key) => same(seat[key], snap[i][key])))
}
