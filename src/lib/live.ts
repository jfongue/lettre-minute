/**
 * Comment un écran apprend que le serveur a peut-être changé : une table de
 * duel où quelqu'un a joué, une invitation qui arrive. Le transport ne porte
 * aucune donnée, il réveille seulement l'écran, qui relit lui-même le serveur
 * (`duel_sync`, `duel_my_invites`) : un signal perdu ou doublé coûte une
 * lecture, jamais une table fausse, et le journal du duel reste ordonné par
 * `seq` et départagé par `stale` quel que soit le transport.
 *
 * Deux transports : le relevé à intervalle, et Realtime (`realtimeTransport`),
 * dont la sonnerie réveille l'écran aussitôt et qui garde le relevé en filet,
 * étiré tant que le canal est abonné, revenu à sa cadence dès qu'il tombe
 * (docs/realtime-migration.md).
 */

export type LiveTopic = { kind: 'duelTable'; table: string } | { kind: 'duelInvites' }

export interface WatchOptions {
  /**
   * La cadence du relevé, en millisecondes. Un transport prévenu des
   * changements peut l'étirer en filet de sécurité, jamais la raccourcir.
   */
  every: number
  /**
   * La cadence du filet tant que Realtime sonne : un message perdu ou une
   * absence qui ne se voit qu'au temps qui passe se rattrapent à ce rythme.
   */
  net?: number
}

export interface LiveTransport {
  readonly name: 'polling' | 'realtime'
  /**
   * Appelle `wake` chaque fois que `topic` a pu changer, jusqu'à l'appel de la
   * fonction rendue. Jamais page cachée : l'écran relit de lui-même à son retour.
   * La première lecture reste à l'écran, qui la fait avant de s'abonner.
   */
  watch(topic: LiveTopic, wake: () => void, options: WatchOptions): () => void
}

/** Ce que le relevé lit du navigateur, remplacé par une doublure dans les tests. */
export interface PollClock {
  hidden(): boolean
  setInterval(tick: () => void, ms: number): unknown
  clearInterval(handle: unknown): void
}

const browserClock: PollClock = {
  hidden: () => typeof document !== 'undefined' && document.hidden,
  setInterval: (tick, ms) => setInterval(tick, ms),
  clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
}

export function pollingTransport(clock: PollClock = browserClock): LiveTransport {
  return {
    name: 'polling',
    watch(_topic, wake, { every }) {
      const handle = clock.setInterval(() => {
        if (!clock.hidden()) wake()
      }, every)
      return () => clock.clearInterval(handle)
    },
  }
}

/**
 * Le canal Realtime d'un sujet, celui que les déclencheurs de 0121 nomment et
 * que les politiques de `realtime.messages` ouvrent : les deux côtés doivent
 * l'écrire pareil. Null pour les invitations d'un joueur encore inconnu.
 */
export function channelOf(topic: LiveTopic, player: string | null): string | null {
  if (topic.kind === 'duelTable') return `duel:${topic.table}`
  return player ? `duel-invites:${player}` : null
}

/**
 * Une socket Realtime vue de haut : s'abonner à un canal privé, entendre ses
 * sonneries et savoir s'il est abonné. Remplacée par une doublure dans les tests.
 */
export interface LiveSocket {
  listen(channel: string, ring: () => void, up: (subscribed: boolean) => void): () => void
}

/**
 * Realtime devant, le relevé derrière : le relevé part à sa cadence d'avant
 * dès l'abonnement demandé, s'étire au filet (`net`) à chaque `SUBSCRIBED` —
 * qui réveille aussi l'écran, puisque ce qui a sonné pendant une coupure est
 * perdu — et revient à sa cadence dès que le canal tombe. Une socket ou un
 * joueur introuvable laisse le relevé seul : jamais moins que lui.
 */
export function realtimeTransport(
  socket: () => Promise<LiveSocket | null>,
  player: () => Promise<string | null>,
  clock: PollClock = browserClock,
): LiveTransport {
  return {
    name: 'realtime',
    watch(topic, wake, { every, net = every }) {
      let handle: unknown = null
      let closed = false
      let stop = () => {}
      const nudge = () => {
        if (!closed && !clock.hidden()) wake()
      }
      const poll = (ms: number) => {
        if (handle !== null) clock.clearInterval(handle)
        handle = clock.setInterval(nudge, ms)
      }
      poll(every)
      void Promise.all([socket(), topic.kind === 'duelInvites' ? player() : Promise.resolve(null)])
        .then(([live, me]) => {
          const channel = channelOf(topic, me)
          if (closed || !live || !channel) return
          stop = live.listen(channel, nudge, (subscribed) => {
            if (closed) return
            poll(subscribed ? Math.max(every, net) : every)
            if (subscribed) nudge()
          })
        })
        .catch(() => {})
      return () => {
        closed = true
        stop()
        if (handle !== null) clock.clearInterval(handle)
      }
    },
  }
}

const polling = pollingTransport()

// The socket's library loads only for a device that listens: the first bundle
// and Reddit's post never carry it.
const realtime = realtimeTransport(
  () => import('./realtime').then((module) => module.liveSocket()),
  () => import('./realtime').then((module) => module.livePlayer()),
)

/**
 * Le transport de ce lancement : Realtime quand la fonctionnalité `realtime`
 * est ouverte au joueur, sinon le relevé seul.
 */
export function liveTransport(useRealtime = false): LiveTransport {
  return useRealtime ? realtime : polling
}
