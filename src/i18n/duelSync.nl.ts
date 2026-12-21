import type { DuelSyncMessages } from './duelSync.fr'

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export const duelSyncNl: DuelSyncMessages = {
  lead: 'Iedereen speelt hetzelfde spel, op dezelfde seconde. De hoogste score wint.',
  cardNote: 'Iedereen tegelijk in hetzelfde spel: de hoogste score wint.',
  cardPlayers: '2 tot 8 spelers',
  cardGuest: 'Log in om met je vrienden te spelen.',
  powersTitle: 'Je krachten',
  powersLead: (slots: number) => (slots > 1 ? 'Tik de twee krachten aan die je meeneemt.' : 'Tik de kracht aan die je meeneemt.'),
  powersNone: 'Nog geen krachten: die verdien je door een level hoger te gaan.',
  powerClosed: (name: string) => `${name} · dicht in een duel`,
  voteTitle: 'Stem op de categorieën',
  voteLead: (votes: number, kept: number) => `Kies er tot ${votes}. De ${kept} met de meeste stemmen worden gespeeld.`,
  voteLeft: (seconds: number) => `${seconds} s`,
  votes: (count: number) => `${count} ${plural(count, 'stem', 'stemmen')}`,
  revealTitle: 'Op het programma',
  sameGame: 'Dezelfde letters en categorieën voor iedereen. Ieder in zijn eigen tempo.',
  loading: 'De woorden komen eraan…',
  waitingTitle: 'Je spel is voorbij',
  waitingLead: (points: string) => `${points} punten. We wachten op de anderen…`,
  playing: 'speelt nog',
  finished: 'klaar',
  recapEyebrow: 'Het overzicht',
  round: (index: number, total: number) => `Paar ${index} van ${total}`,
  passed: 'overgeslagen',
  nothing: 'niets',
  sameWord: 'zelfde woord',
  faster: 'Tik om te versnellen',
  toPodium: 'Naar het podium',
  podiumEyebrow: 'Uitslag',
  scoreLine: (words: number, points: string) => `${words} ${plural(words, 'woord', 'woorden')} · ${points} ptn`,
  tie: 'Gelijkspel!',
  approx: 'één letter ernaast',
  hushed: 'klok bevroren',
  outdated: 'Iemand aan deze tafel moet Lettre Minute bijwerken om duels te spelen.',
  /** Les trois temps des règles : le vote, la même partie, le score. */
  tutorial: [
    ['Eerst stemmen', 'Iedereen kiest zijn favoriete categorieën. De categorieën met de meeste stemmen worden gespeeld.'],
    ['Zelfde spel, zelfde seconde', 'Iedereen krijgt dezelfde letters en categorieën, in dezelfde volgorde. Je krachten gaan mee.'],
    ['De hoogste score wint', 'Tijdens het spel zie je de scores van de anderen stijgen. Aan het eind toont het overzicht wie wat antwoordde.'],
  ],
}
