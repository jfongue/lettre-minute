import type { DuelSyncMessages } from './duelSync.fr'

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export const duelSyncDe: DuelSyncMessages = {
  cardNote: 'Alle gleichzeitig in derselben Partie: Die höchste Punktzahl gewinnt.',
  cardPlayers: '2 bis 8 Spieler',
  cardGuest: 'Melde dich an, um mit deinen Freunden zu spielen.',
  powersTitle: 'Deine Kräfte',
  powersNone: 'Noch keine Kräfte: Du bekommst sie mit jedem Level.',
  voteTitle: 'Stimm über die Kategorien ab',
  voteLead: (votes: number, kept: number) => `Wähle bis zu ${votes}. Die ${kept} mit den meisten Stimmen werden gespielt.`,
  voteLeft: (seconds: number) => `${seconds} s`,
  votes: (count: number) => `${count} ${plural(count, 'Stimme', 'Stimmen')}`,
  revealTitle: 'Gespielt wird',
  sameGame: 'Gleiche Buchstaben, gleiche Kategorien für alle. Jeder in seinem Tempo.',
  loading: 'Die Wörter kommen…',
  waitingTitle: 'Deine Partie ist vorbei',
  waitingLead: 'Die anderen spielen noch. Die Rangliste wartet auf die Auswertung.',
  waitingLate: 'Nur noch ein paar Sekunden…',
  secondsLeft: (seconds: number) => `${seconds} s`,
  recapEyebrow: 'Die Übersicht',
  liveTitle: 'Rangliste',
  round: (index: number, total: number) => `Paar ${index} von ${total}`,
  passed: 'übersprungen',
  nothing: 'nichts',
  sameWord: 'gleiches Wort',
  /** Le bouton du récap qui passe au couple suivant. */
  nextCard: 'Weiter',
  toPodium: 'Zum Podium',
  podiumEyebrow: 'Ergebnis',
  winnerDrum: 'Und gewonnen hat…',
  winnerName: (names: string) => `${names}!`,
  winnerYou: 'Das bist du!',
  detailTitle: 'Paar für Paar',
  scoreLine: (words: number, points: string) => `${words} ${plural(words, 'Wort', 'Wörter')} · ${points} Pkt.`,
  tie: 'Gleichstand!',
  approx: 'ein Buchstabe daneben',
  hushed: 'Uhr angehalten',
  rematchCall: 'Eine Revanche wurde gestartet!',
  rematchJoin: 'Mitmachen',
  /** La place libre du salon, qui ouvre la table aux inconnus. */
  seatOpen: 'Tippen, um sie für alle zu öffnen',
  seatPublic: 'Für alle offen',
  /** Ce qu'un pouvoir a coûté ou rapporté, après son nom : « Esquive · −3 s ». */
  costSeconds: (seconds: number) => `−${seconds} s`,
  free: 'gratis',
  bonusPoints: (points: number) => `+${points}`,
  outdated: 'Jemand an diesem Tisch muss Lettre Minute aktualisieren, um Duelle zu spielen.',
  /** Les trois temps des règles : le vote, la même partie, le score. */
  tutorial: [
    ['Erst wird abgestimmt', 'Jeder wählt seine Lieblingskategorien. Die mit den meisten Stimmen werden gespielt.'],
    ['Gleiche Partie, gleiche Sekunde', 'Alle bekommen dieselben Buchstaben und Kategorien, in derselben Reihenfolge. Deine Kräfte kommen mit.'],
    ['Die höchste Punktzahl gewinnt', 'Während der Partie siehst du die Punkte der anderen steigen. Am Ende zeigt die Übersicht, wer was geantwortet hat.'],
  ],
}
