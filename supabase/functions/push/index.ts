// Drains `push_outbox` (migration 0009): woken by the database through pg_net
// on every new row, and every minute by pg_cron. Deployed with
// `--no-verify-jwt`: the caller is the database, which proves itself with the
// `x-push-secret` it drew itself rather than a user's token.
//
// A line of the queue either names a challenge (`challenge_id`) or a duel table
// (`table_id`, migration 0060). `joined` and `passed` (0133) name whoever
// played an open challenge, and carry their points. A `duel_cancel` carries no text: it is the
// silent message that takes the invitation's notification back down.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { accessToken, send, sendSilent, type Outcome, type ServiceAccount } from './fcm.ts'
import { pushText, type PushKind } from './messages.ts'

interface Row {
  id: number
  kind: PushKind
  challenge_id: string | null
  table_id: string | null
  token: string | null
  lang: string
  owner_name: string
  players: number
  /** The points of whoever played, for `joined` and `passed` (0133). */
  score: number | null
}

/** What Android files a notification under — and the handle that removes it. */
const duelTag = (table: string) => `duel:${table}`

Deno.serve(async (request) => {
  const url = Deno.env.get('SUPABASE_URL')!
  const supabase = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  // The database draws the shared secret (migration 0010); the function tells
  // it where to call, and learns what its caller must present.
  const { data: secret } = await supabase.rpc('push_config', { p_url: `${url}/functions/v1/push` })
  if (typeof secret !== 'string' || request.headers.get('x-push-secret') !== secret) {
    return new Response('forbidden', { status: 403 })
  }

  const account = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? 'null') as ServiceAccount | null
  if (!account) return new Response('FCM_SERVICE_ACCOUNT missing', { status: 500 })
  const { data, error } = await supabase.rpc('claim_push_batch', { p_limit: 200 })
  if (error) return new Response(error.message, { status: 500 })
  const rows = (data ?? []) as Row[]
  if (rows.length === 0) return Response.json({ sent: 0 })

  const bearer = rows.some((row) => row.token) ? await accessToken(account) : ''
  // A message is done once every phone of its player has it; one phone to
  // retry keeps it in the queue, and the others may get it twice — rare, and
  // Android's tag folds the second into the first.
  const retry = new Set<number>()
  const dead: string[] = []
  await Promise.all(
    rows.map(async (row) => {
      if (!row.token) return
      const table = row.table_id
      let outcome: Outcome
      try {
        if (row.kind === 'duel_cancel') {
          outcome = await sendSilent(account, bearer, {
            token: row.token,
            data: { kind: row.kind, table: table ?? '', tag: table ? duelTag(table) : '' },
          })
        } else {
          const { title, body } = pushText(row.kind, row.lang, row.owner_name, row.players, row.score ?? 0)
          outcome = await send(account, bearer, {
            token: row.token,
            title,
            body,
            data: table ? { kind: row.kind, table } : row.kind === 'pool' ? { kind: row.kind } : { kind: row.kind, challenge: row.challenge_id ?? '' },
            // A challenge's arrivals fold into one notification: the latest says it all.
            tag: table ? duelTag(table) : row.kind === 'pool' ? 'pool' : row.kind === 'joined' || row.kind === 'passed' ? `open:${row.challenge_id}` : `${row.kind}:${row.challenge_id}`,
          })
        }
      } catch {
        outcome = 'retry'
      }
      if (outcome === 'dead') dead.push(row.token)
      if (outcome === 'retry') retry.add(row.id)
    }),
  )

  const done = [...new Set(rows.map((row) => row.id))].filter((id) => !retry.has(id))
  await supabase.rpc('finish_push_batch', { p_sent: done, p_dead: dead })
  return Response.json({ sent: done.length, retry: retry.size, dead: dead.length })
})
