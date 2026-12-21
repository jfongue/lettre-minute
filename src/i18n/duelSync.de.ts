import type { DuelSyncMessages } from './duelSync.fr'

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export const duelSyncDe: DuelSyncMessages = {
  lead: 'Alle spielen dieselbe Partie, in derselben Sekunde. Die höchste Punktzahl gewinnt.',
  cardNote: 'Alle gleichzeitig in derselben Partie: Die höchste Punktzahl gewinnt.',
  cardPlayers: '2 bis 8 Spieler',
  cardGuest: 'Melde dich an, um mit deinen Freunden zu spielen.',
  powersTitle: 'Deine Kräfte',
  powersLead: (slots: number) => (slots > 1 ? 'Tippe die zwei Kräfte an, die du mitnimmst.' : 'Tippe die Kraft an, die du mitnimmst.'),
  powersNone: 'Noch keine Kräfte: Du bekommst sie mit jedem Level.',
  powerClosed: (name: string) => `${name} · im Duell gesperrt`,
  voteTitle: 'Stimm über die Kategorien ab',
  voteLead: (votes: number, kept: number) => `Wähle bis zu ${votes}. Die ${kept} mit den meisten Stimmen werden gespielt.`,
  voteLeft: (seconds: number) => `${seconds} s`,
  votes: (count: number) => `${count} ${plural(count, 'Stimme', 'Stimmen')}`,
  revealTitle: 'Gespielt wird',
  sameGame: 'Gleiche Buchstaben, gleiche Kategorien für alle. Jeder in seinem Tempo.',
  loading: 'Die Wörter kommen…',
  waitingTitle: 'Deine Partie ist vorbei',
  waitingLead: (points: string) => `${points} Punkte. Wir warten auf die anderen…`,
  playing: 'spielt noch',
  finished: 'fertig',
  recapEyebrow: 'Die Übersicht',
  round: (index: number, total: number) => `Paar ${index} von ${total}`,
  passed: 'übersprungen',
  nothing: 'nichts',
  sameWord: 'gleiches Wort',
  faster: 'Tippen zum Beschleunigen',
  toPodium: 'Zum Podium',
  podiumEyebrow: 'Ergebnis',
  scoreLine: (words: number, points: string) => `${words} ${plural(words, 'Wort', 'Wörter')} · ${points} Pkt.`,
  tie: 'Gleichstand!',
  approx: 'ein Buchstabe daneben',
  hushed: 'Uhr angehalten',
  outdated: 'Jemand an diesem Tisch muss Lettre Minute aktualisieren, um Duelle zu spielen.',
  /** Les trois temps des règles : le vote, la même partie, le score. */
  tutorial: [
    ['Erst wird abgestimmt', 'Jeder wählt seine Lieblingskategorien. Die mit den meisten Stimmen werden gespielt.'],
    ['Gleiche Partie, gleiche Sekunde', 'Alle bekommen dieselben Buchstaben und Kategorien, in derselben Reihenfolge. Deine Kräfte kommen mit.'],
    ['Die höchste Punktzahl gewinnt', 'Während der Partie siehst du die Punkte der anderen steigen. Am Ende zeigt die Übersicht, wer was geantwortet hat.'],
  ],
}
