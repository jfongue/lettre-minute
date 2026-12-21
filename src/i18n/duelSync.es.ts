import type { DuelSyncMessages } from './duelSync.fr'

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export const duelSyncEs: DuelSyncMessages = {
  cardNote: 'Todos a la vez en la misma partida: gana la puntuación más alta.',
  cardPlayers: 'De 2 a 8 jugadores',
  cardGuest: 'Inicia sesión para jugar con tus amigos.',
  powersTitle: 'Tus poderes',
  powersNone: 'Aún no tienes poderes: se ganan subiendo de nivel.',
  voteTitle: 'Vota las categorías',
  voteLead: (votes: number, kept: number) => `Marca hasta ${votes}. Las ${kept} más votadas forman la partida.`,
  voteLeft: (seconds: number) => `${seconds} s`,
  votes: (count: number) => `${count} ${plural(count, 'voto', 'votos')}`,
  revealTitle: 'En juego',
  sameGame: 'Mismas letras y mismas categorías para todos. Cada uno a su ritmo.',
  loading: 'Llegan las palabras…',
  waitingTitle: 'Tu partida ha terminado',
  waitingLead: 'Los demás siguen jugando. La clasificación espera al resumen.',
  waitingLate: 'Solo unos segundos más…',
  secondsLeft: (seconds: number) => `${seconds} s`,
  recapEyebrow: 'El resumen',
  liveTitle: 'La clasificación',
  round: (index: number, total: number) => `Pareja ${index} de ${total}`,
  passed: 'pasó',
  nothing: 'nada',
  sameWord: 'misma palabra',
  /** Le bouton du récap qui passe au couple suivant. */
  nextCard: 'Saltar',
  toPodium: 'Ver el podio',
  podiumEyebrow: 'Resultado',
  winnerDrum: 'Y el ganador es…',
  winnerName: (names: string) => `¡${names}!`,
  winnerYou: '¡Eres tú!',
  detailTitle: 'Pareja por pareja',
  scoreLine: (words: number, points: string) => `${words} ${plural(words, 'palabra', 'palabras')} · ${points} pts`,
  tie: '¡Empate!',
  approx: 'a una letra',
  hushed: 'reloj congelado',
  rematchCall: '¡Revancha en marcha!',
  rematchJoin: 'Unirme',
  /** La place libre du salon, qui ouvre la table aux inconnus. */
  seatOpen: 'Toca para abrirla a todos',
  seatPublic: 'Abierta a todos',
  /** Ce qu'un pouvoir a coûté ou rapporté, après son nom : « Esquive · −3 s ». */
  costSeconds: (seconds: number) => `−${seconds} s`,
  free: 'gratis',
  bonusPoints: (points: number) => `+${points}`,
  outdated: 'Un jugador de la mesa tiene que actualizar Lettre Minute para jugar al duelo.',
  /** Les trois temps des règles : le vote, la même partie, le score. */
  tutorial: [
    ['Primero, se vota', 'Cada uno marca sus categorías favoritas. Las más votadas forman la partida.'],
    ['Misma partida, mismo segundo', 'Todos reciben las mismas letras y las mismas categorías, en el mismo orden. Tus poderes van contigo.'],
    ['Gana la puntuación más alta', 'Durante la partida ves subir la puntuación de los demás. Al final, el resumen muestra quién respondió qué.'],
  ],
}
