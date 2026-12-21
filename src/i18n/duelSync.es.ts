import type { DuelSyncMessages } from './duelSync.fr'

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export const duelSyncEs: DuelSyncMessages = {
  lead: 'Todos juegan la misma partida, en el mismo segundo. Gana la puntuación más alta.',
  cardNote: 'Todos a la vez en la misma partida: gana la puntuación más alta.',
  cardPlayers: 'De 2 a 8 jugadores',
  cardGuest: 'Inicia sesión para jugar con tus amigos.',
  powersTitle: 'Tus poderes',
  powersLead: (slots: number) => (slots > 1 ? 'Toca los dos poderes que te llevas.' : 'Toca el poder que te llevas.'),
  powersNone: 'Aún no tienes poderes: se ganan subiendo de nivel.',
  powerClosed: (name: string) => `${name} · cerrado en duelo`,
  voteTitle: 'Vota las categorías',
  voteLead: (votes: number, kept: number) => `Marca hasta ${votes}. Las ${kept} más votadas forman la partida.`,
  voteLeft: (seconds: number) => `${seconds} s`,
  votes: (count: number) => `${count} ${plural(count, 'voto', 'votos')}`,
  revealTitle: 'En juego',
  sameGame: 'Mismas letras y mismas categorías para todos. Cada uno a su ritmo.',
  loading: 'Llegan las palabras…',
  waitingTitle: 'Tu partida ha terminado',
  waitingLead: (points: string) => `${points} puntos. Esperamos a los demás…`,
  playing: 'sigue jugando',
  finished: 'ha terminado',
  recapEyebrow: 'El resumen',
  round: (index: number, total: number) => `Pareja ${index} de ${total}`,
  passed: 'pasó',
  nothing: 'nada',
  sameWord: 'misma palabra',
  faster: 'Toca para acelerar',
  toPodium: 'Ver el podio',
  podiumEyebrow: 'Resultado',
  scoreLine: (words: number, points: string) => `${words} ${plural(words, 'palabra', 'palabras')} · ${points} pts`,
  tie: '¡Empate!',
  approx: 'a una letra',
  hushed: 'reloj congelado',
  outdated: 'Un jugador de la mesa tiene que actualizar Lettre Minute para jugar al duelo.',
  /** Les trois temps des règles : le vote, la même partie, le score. */
  tutorial: [
    ['Primero, se vota', 'Cada uno marca sus categorías favoritas. Las más votadas forman la partida.'],
    ['Misma partida, mismo segundo', 'Todos reciben las mismas letras y las mismas categorías, en el mismo orden. Tus poderes van contigo.'],
    ['Gana la puntuación más alta', 'Durante la partida ves subir la puntuación de los demás. Al final, el resumen muestra quién respondió qué.'],
  ],
}
