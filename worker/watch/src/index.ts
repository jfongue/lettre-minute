import { EmailMessage } from 'cloudflare:email'

/**
 * Watches the game's server from outside it: lm-watchdog, which sees far more,
 * dies with the machine it runs on. Every minute, asks for a row the way a
 * player's device does; mails the owner when nothing comes back, every six
 * hours while it lasts, and once when it is over (README.md).
 */
interface Env {
  STATE: KVNamespace
  MAIL: SendEmail
  PROBE_URL: string
  ANON_KEY: string
  FROM: string
  TO: string
}

interface Outage {
  since: number
  mailed: number
}

const REMIND_MS = 6 * 3600_000
/** A restart of the database takes twenty seconds: it is not an outage. */
const RETRY_MS = [0, 20_000, 20_000]

/** Null when the server served data, else what went wrong. */
async function probe(env: Env): Promise<string | null> {
  let failure = ''
  for (const wait of RETRY_MS) {
    if (wait > 0) await new Promise((done) => setTimeout(done, wait))
    try {
      const response = await fetch(env.PROBE_URL, {
        headers: { apikey: env.ANON_KEY },
        signal: AbortSignal.timeout(8000),
        cf: { cacheTtl: 0 },
      })
      if (response.ok && Array.isArray(await response.json())) return null
      failure = `code ${response.status}`
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error)
    }
  }
  return failure
}

const base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))

async function mail(env: Env, subject: string, body: string): Promise<void> {
  const raw = [
    `From: Lettre Minute sonde <${env.FROM}>`,
    `To: <${env.TO}>`,
    `Subject: =?UTF-8?B?${base64(`[db.fongue.net] ${subject}`)}?=`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${env.FROM.split('@')[1]}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64(body),
  ].join('\r\n')
  await env.MAIL.send(new EmailMessage(env.FROM, env.TO, raw))
}

const clock = (at: number) =>
  new Date(at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' })

export default {
  async scheduled(_event, env) {
    const failure = await probe(env)
    const outage = await env.STATE.get<Outage>('outage', 'json')
    const now = Date.now()

    if (failure === null) {
      if (!outage) return
      await mail(env, 'le serveur répond de nouveau', `Coupé depuis le ${clock(outage.since)}, revenu le ${clock(now)}.`)
      await env.STATE.delete('outage')
      return
    }
    if (outage && now - outage.mailed < REMIND_MS) return
    const since = outage?.since ?? now
    await mail(
      env,
      'le serveur ne répond plus',
      `Vu de l’extérieur, le serveur du jeu ne sert plus de données depuis le ${clock(since)} (${failure}).\r\n\r\nSi la machine répond encore : ssh root@89.234.181.125 lm-ops status\r\nSinon : la console PulseHeberg, service 90160.`,
    )
    // Written once the mail is gone: a mail that failed is tried again a minute later.
    await env.STATE.put('outage', JSON.stringify({ since, mailed: now } satisfies Outage))
  },
} satisfies ExportedHandler<Env>
