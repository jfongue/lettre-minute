import { RealtimeClient } from '@supabase/realtime-js'
import type { LiveSocket } from './live'
import { anonKey, connect, projectUrl, supabase } from './supabase'

/**
 * La socket Realtime de l'appareil, une seule pour tous les canaux, chargée
 * par `liveTransport` seulement quand la fonctionnalité `realtime` est
 * ouverte. Les canaux sont privés : le serveur juge à l'abonnement, par la
 * politique de `realtime.messages` (0121), qui entend quel canal.
 */

/** Une socket sans canal se ferme d'elle-même : rien ne reste ouvert hors du duel et de l'accueil. */
const IDLE_CLOSE_MS = 5000

let client: RealtimeClient | null = null

function socket(): RealtimeClient | null {
  if (client) return client
  if (!supabase || !projectUrl || !anonKey) return null
  const auth = supabase.auth
  client = new RealtimeClient(`${projectUrl.replace(/^http/, 'ws').replace(/\/$/, '')}/realtime/v1`, {
    params: { apikey: anonKey },
    // Asked again at every heartbeat: a private channel closes when its token
    // expires, and the session renews its token on its own.
    accessToken: async () => (await auth.getSession()).data.session?.access_token ?? null,
    disconnectOnEmptyChannelsAfterMs: IDLE_CLOSE_MS,
    logLevel: 'error',
  })
  return client
}

export async function liveSocket(): Promise<LiveSocket | null> {
  // An account first: a private channel heard under the public key is refused.
  if (!(await connect())) return null
  const live = socket()
  if (!live) return null
  // Resolve the session JWT before subscribing: RealtimeClient.connect() starts
  // setAuth() without awaiting it, so the first phx_join would carry no
  // access_token and fall back to the anon apikey.
  await live.setAuth()
  if (!live.accessTokenValue) return null
  return {
    listen(topic, ring, up) {
      const channel = live.channel(topic, { config: { private: true } })
      channel.on('broadcast', { event: '*' }, (message) => ring(message.payload))
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') up(true)
        else up(false)
      })
      return () => void live.removeChannel(channel)
    },
  }
}

export async function livePlayer(): Promise<string | null> {
  return (await connect())?.userId ?? null
}
