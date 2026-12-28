// Checks a Premium purchase token with the Google Play Developer API
// (purchases.products.get) and marks the row `record_purchase` wrote
// (migration 0063) `verified` or `refused`. Called by the app right after
// the purchase, with the player's own session: the function finds the player
// in the JWT and only touches that player's row.
//
// PLAY_SERVICE_ACCOUNT is the service account's JSON key (see
// store/android/premium.md). Without it the row becomes `unverified`, which
// counts as Premium for three days (`premium_bought`, 0173).
//
// The database also calls it at night, with the `x-premium-secret` it drew
// itself, to look again at what waits and at what may have been refunded.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

const PACKAGE = 'fr.lettreminute.app'

function base64url(data: ArrayBuffer | string): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data)
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function accessToken(account: { client_email: string; private_key: string }): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const claims = {
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3000,
  }
  const unsigned = `${base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64url(JSON.stringify(claims))}`
  const pem = account.private_key.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '')
  const key = await crypto.subtle.importKey(
    'pkcs8',
    Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned))
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${base64url(signature)}`,
    }),
  })
  if (!response.ok) throw new Error(`token ${response.status}`)
  return (await response.json()).access_token as string
}

type State = 'pending' | 'verified' | 'refused'

/** What Google says of a token; null when it could not be asked, or answered neither way. */
async function ask(bearer: string, product: string, token: string): Promise<State | null> {
  const url =
    `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}` +
    `/purchases/products/${encodeURIComponent(product)}/tokens/${encodeURIComponent(token)}`
  const response = await fetch(url, { headers: { authorization: `Bearer ${bearer}` } })
  // Google does not know this token: forged. Any other failure is ours or Google's, left for a retry.
  if (response.status === 404 || response.status === 410 || response.status === 400) return 'refused'
  if (!response.ok) return null
  const purchase = await response.json()
  // purchaseState: 0 purchased, 1 canceled or refunded, 2 pending.
  return purchase.purchaseState === 0 ? 'verified' : purchase.purchaseState === 2 ? 'pending' : 'refused'
}

function marked(state: State) {
  const now = new Date().toISOString()
  return { state, checked_at: now, verified_at: state === 'verified' ? now : null }
}

/**
 * The night's second look (`kick_premium`, 0173): refunds, and purchases left
 * without an answer. Claimed only once Google's door is open, so that a
 * missing or broken key costs no turn.
 */
async function recheck(supabase: SupabaseClient, secret: string | undefined): Promise<Response> {
  if (!secret) return Response.json({ checked: 0, reason: 'PLAY_SERVICE_ACCOUNT missing' })
  const bearer = await accessToken(JSON.parse(secret))
  const { data, error } = await supabase.rpc('claim_premium_checks')
  if (error) return new Response(error.message, { status: 500 })
  const rows = (data ?? []) as { id: string; product: string; token: string; state: string }[]
  let changed = 0
  for (const row of rows) {
    const state = await ask(bearer, row.product, row.token).catch(() => null)
    if (!state || state === row.state) continue
    await supabase.from('purchases').update(marked(state)).eq('id', row.id)
    changed += 1
  }
  return Response.json({ checked: rows.length, changed })
}

// The app's page is another origin than the server: its authorization header
// first asks with an OPTIONS, which carries no session. Refused, the check
// itself never leaves the phone.
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS })
  const response = await verify(request)
  for (const [name, value] of Object.entries(CORS)) response.headers.set(name, value)
  return response
})

async function verify(request: Request): Promise<Response> {
  const url = Deno.env.get('SUPABASE_URL')!
  const supabase = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const secret = Deno.env.get('PLAY_SERVICE_ACCOUNT')

  const knock = request.headers.get('x-premium-secret')
  if (knock !== null) {
    const { data: expected } = await supabase.rpc('premium_config', { p_url: `${url}/functions/v1/premium-verify` })
    if (typeof expected !== 'string' || knock !== expected) return new Response('forbidden', { status: 403 })
    return recheck(supabase, secret).catch((failure) => {
      console.warn(failure instanceof Error ? failure.message : failure)
      return Response.json({ checked: 0 }, { status: 502 })
    })
  }

  const jwt = (request.headers.get('authorization') ?? '').replace(/^Bearer /i, '')
  const { data: user } = await supabase.auth.getUser(jwt)
  if (!user.user) return new Response('forbidden', { status: 403 })

  const { product, token } = await request.json().catch(() => ({}))
  if (typeof product !== 'string' || typeof token !== 'string') return new Response('invalid', { status: 400 })

  const { data: row } = await supabase
    .from('purchases')
    .select('id, state')
    .eq('account', user.user.id)
    .eq('token', token)
    .eq('product', product)
    .eq('provider', 'play')
    .maybeSingle()
  if (!row) return new Response('unknown purchase', { status: 404 })
  if (row.state === 'verified') return Response.json({ state: 'verified' })

  if (!secret) {
    // A purchase Google refused stays refused, key or no key.
    if (row.state === 'refused') return Response.json({ state: 'refused' })
    await supabase.from('purchases').update({ state: 'unverified' }).eq('id', row.id)
    return Response.json({ state: 'unverified' })
  }

  try {
    const state = await ask(await accessToken(JSON.parse(secret)), product, token)
    if (!state) return Response.json({ state: row.state }, { status: 502 })
    await supabase.from('purchases').update(marked(state)).eq('id', row.id)
    return Response.json({ state })
  } catch (failure) {
    console.warn(failure instanceof Error ? failure.message : failure)
    return Response.json({ state: row.state }, { status: 502 })
  }
}
