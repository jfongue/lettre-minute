import type { DuelSyncMessages } from './duelSync.fr'

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export const duelSyncIt: DuelSyncMessages = {
  lead: 'Tutti giocano la stessa partita, nello stesso secondo. Vince il punteggio più alto.',
  cardNote: 'Tutti insieme sulla stessa partita: vince il punteggio più alto.',
  cardPlayers: 'Da 2 a 8 giocatori',
  cardGuest: 'Accedi per giocare con i tuoi amici.',
  powersTitle: 'I tuoi poteri',
  powersLead: (slots: number) => (slots > 1 ? 'Tocca i due poteri da portare.' : 'Tocca il potere da portare.'),
  powersNone: 'Ancora nessun potere: si guadagnano salendo di livello.',
  powerClosed: (name: string) => `${name} · chiuso nel duello`,
  voteTitle: 'Vota le categorie',
  voteLead: (votes: number, kept: number) => `Scegline fino a ${votes}. Le ${kept} più votate fanno la partita.`,
  voteLeft: (seconds: number) => `${seconds} s`,
  votes: (count: number) => `${count} ${plural(count, 'voto', 'voti')}`,
  revealTitle: 'In programma',
  sameGame: 'Stesse lettere e stesse categorie per tutti. Ognuno al suo ritmo.',
  loading: 'Arrivano le parole…',
  waitingTitle: 'La tua partita è finita',
  waitingLead: (points: string) => `${points} punti. Aspettiamo gli altri…`,
  playing: 'gioca ancora',
  finished: 'ha finito',
  recapEyebrow: 'Il riepilogo',
  round: (index: number, total: number) => `Coppia ${index} di ${total}`,
  passed: 'saltata',
  nothing: 'niente',
  sameWord: 'stessa parola',
  faster: 'Tocca per accelerare',
  toPodium: 'Vedi il podio',
  podiumEyebrow: 'Risultato',
  scoreLine: (words: number, points: string) => `${words} ${plural(words, 'parola', 'parole')} · ${points} pt`,
  tie: 'Pareggio!',
  approx: 'per una lettera',
  hushed: 'tempo fermo',
  outdated: 'Un giocatore del tavolo deve aggiornare Lettre Minute per giocare al duello.',
  /** Les trois temps des règles : le vote, la même partie, le score. */
  tutorial: [
    ['Prima si vota', 'Ognuno sceglie le sue categorie preferite. Le più votate fanno la partita.'],
    ['Stessa partita, stesso secondo', 'Tutti ricevono le stesse lettere e le stesse categorie, nello stesso ordine. I tuoi poteri vengono con te.'],
    ['Vince il punteggio più alto', 'Durante la partita vedi salire il punteggio degli altri. Alla fine, il riepilogo mostra chi ha risposto cosa.'],
  ],
}
