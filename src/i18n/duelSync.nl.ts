import type { DuelSyncMessages } from './duelSync.fr'

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export const duelSyncNl: DuelSyncMessages = {
  cardNote: 'Iedereen tegelijk in hetzelfde spel: de hoogste score wint.',
  cardPlayers: '2 tot 8 spelers',
  cardGuest: 'Log in om met je vrienden te spelen.',
  powersTitle: 'Je krachten',
  powersNone: 'Nog geen krachten: die verdien je door een level hoger te gaan.',
  voteTitle: 'Stem op de categorieën',
  voteLead: (votes: number, kept: number) => `Kies er tot ${votes}. De ${kept} met de meeste stemmen worden gespeeld.`,
  voteLeft: (seconds: number) => `${seconds} s`,
  votes: (count: number) => `${count} ${plural(count, 'stem', 'stemmen')}`,
  revealTitle: 'Op het programma',
  sameGame: 'Dezelfde letters en categorieën voor iedereen. Ieder in zijn eigen tempo.',
  loading: 'De woorden komen eraan…',
  waitingTitle: 'Je spel is voorbij',
  waitingLead: 'De anderen spelen nog. De stand wacht op het overzicht.',
  waitingLate: 'Nog maar een paar seconden…',
  secondsLeft: (seconds: number) => `${seconds} s`,
  recapEyebrow: 'Het overzicht',
  liveTitle: 'De stand',
  round: (index: number, total: number) => `Paar ${index} van ${total}`,
  passed: 'overgeslagen',
  nothing: 'niets',
  sameWord: 'zelfde woord',
  /** Le bouton du récap qui passe au couple suivant. */
  nextCard: 'Overslaan',
  toPodium: 'Naar het podium',
  podiumEyebrow: 'Uitslag',
  winnerDrum: 'En de winnaar is…',
  winnerName: (names: string) => `${names}!`,
  winnerYou: 'Dat ben jij!',
  detailTitle: 'Paar per paar',
  scoreLine: (words: number, points: string) => `${words} ${plural(words, 'woord', 'woorden')} · ${points} ptn`,
  tie: 'Gelijkspel!',
  approx: 'één letter ernaast',
  hushed: 'klok bevroren',
  rematchCall: 'Er is een revanche gestart!',
  rematchJoin: 'Meedoen',
  /** La place libre du salon, qui ouvre la table aux inconnus. */
  seatOpen: 'Tik om voor iedereen te openen',
  seatPublic: 'Open voor iedereen',
  /** Ce qu'un pouvoir a coûté ou rapporté, après son nom : « Esquive · −3 s ». */
  costSeconds: (seconds: number) => `−${seconds} s`,
  free: 'gratis',
  bonusPoints: (points: number) => `+${points}`,
  outdated: 'Iemand aan deze tafel moet Lettre Minute bijwerken om duels te spelen.',
  /** Les trois temps des règles : le vote, la même partie, le score. */
  tutorial: [
    ['Eerst stemmen', 'Iedereen kiest zijn favoriete categorieën. De categorieën met de meeste stemmen worden gespeeld.'],
    ['Zelfde spel, zelfde seconde', 'Iedereen krijgt dezelfde letters en categorieën, in dezelfde volgorde. Je krachten gaan mee.'],
    ['De hoogste score wint', 'Tijdens het spel zie je de scores van de anderen stijgen. Aan het eind toont het overzicht wie wat antwoordde.'],
  ],
}
