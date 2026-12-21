import type { DuelSyncMessages } from './duelSync.fr'

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export const duelSyncIt: DuelSyncMessages = {
  cardNote: 'Tutti insieme sulla stessa partita: vince il punteggio più alto.',
  cardPlayers: 'Da 2 a 8 giocatori',
  cardGuest: 'Accedi per giocare con i tuoi amici.',
  powersTitle: 'I tuoi poteri',
  powersNone: 'Ancora nessun potere: si guadagnano salendo di livello.',
  voteTitle: 'Vota le categorie',
  voteLead: (votes: number, kept: number) => `Scegline fino a ${votes}. Le ${kept} più votate fanno la partita.`,
  voteLeft: (seconds: number) => `${seconds} s`,
  votes: (count: number) => `${count} ${plural(count, 'voto', 'voti')}`,
  revealTitle: 'In programma',
  sameGame: 'Stesse lettere e stesse categorie per tutti. Ognuno al suo ritmo.',
  loading: 'Arrivano le parole…',
  waitingTitle: 'La tua partita è finita',
  waitingLead: 'Gli altri giocano ancora. La classifica aspetta il riepilogo.',
  waitingLate: 'Ancora qualche secondo…',
  secondsLeft: (seconds: number) => `${seconds} s`,
  recapEyebrow: 'Il riepilogo',
  liveTitle: 'La classifica',
  round: (index: number, total: number) => `Coppia ${index} di ${total}`,
  passed: 'saltata',
  nothing: 'niente',
  sameWord: 'stessa parola',
  /** Le bouton du récap qui passe au couple suivant. */
  nextCard: 'Salta',
  toPodium: 'Vedi il podio',
  podiumEyebrow: 'Risultato',
  winnerDrum: 'E il vincitore è…',
  winnerName: (names: string) => `${names}!`,
  winnerYou: 'Sei tu!',
  detailTitle: 'Coppia per coppia',
  scoreLine: (words: number, points: string) => `${words} ${plural(words, 'parola', 'parole')} · ${points} pt`,
  tie: 'Pareggio!',
  approx: 'per una lettera',
  hushed: 'tempo fermo',
  rematchCall: 'È partita una rivincita!',
  rematchJoin: 'Unisciti',
  /** La place libre du salon, qui ouvre la table aux inconnus. */
  seatOpen: 'Tocca per aprirla a tutti',
  seatPublic: 'Aperta a tutti',
  /** Ce qu'un pouvoir a coûté ou rapporté, après son nom : « Esquive · −3 s ». */
  costSeconds: (seconds: number) => `−${seconds} s`,
  free: 'gratis',
  bonusPoints: (points: number) => `+${points}`,
  outdated: 'Un giocatore del tavolo deve aggiornare Lettre Minute per giocare al duello.',
  /** Les trois temps des règles : le vote, la même partie, le score. */
  tutorial: [
    ['Prima si vota', 'Ognuno sceglie le sue categorie preferite. Le più votate fanno la partita.'],
    ['Stessa partita, stesso secondo', 'Tutti ricevono le stesse lettere e le stesse categorie, nello stesso ordine. I tuoi poteri vengono con te.'],
    ['Vince il punteggio più alto', 'Durante la partita vedi salire il punteggio degli altri. Alla fine, il riepilogo mostra chi ha risposto cosa.'],
  ],
}
