import type { DuelSyncMessages } from './duelSync.fr'

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export const duelSyncEn: DuelSyncMessages = {
  cardNote: 'Everyone at once on the same game: the highest score wins.',
  cardPlayers: '2 to 8 players',
  cardGuest: 'Sign in to play with your friends.',
  powersTitle: 'Your powers',
  powersNone: 'No powers yet: you earn them by levelling up.',
  voteTitle: 'Vote for the categories',
  voteLead: (votes: number, kept: number) => `Tick up to ${votes}. The ${kept} with the most votes make the game.`,
  voteLeft: (seconds: number) => `${seconds}s`,
  votes: (count: number) => `${count} ${plural(count, 'vote', 'votes')}`,
  revealTitle: 'Coming up',
  sameGame: 'Same letters and same categories for everyone. Each at their own pace.',
  loading: 'Fetching the words…',
  waitingTitle: 'Your game is over',
  waitingLead: 'The others are still playing. The standings wait for the recap.',
  waitingLate: 'Just a few more seconds…',
  secondsLeft: (seconds: number) => `${seconds} s`,
  recapEyebrow: 'The recap',
  liveTitle: 'Standings',
  round: (index: number, total: number) => `Pair ${index} of ${total}`,
  passed: 'skipped',
  nothing: 'nothing',
  sameWord: 'same word',
  /** Le bouton du récap qui passe au couple suivant. */
  nextCard: 'Skip',
  toPodium: 'See the podium',
  podiumEyebrow: 'Result',
  winnerDrum: 'And the winner is…',
  winnerName: (names: string) => `${names}!`,
  winnerYou: 'That’s you!',
  detailTitle: 'Pair by pair',
  scoreLine: (words: number, points: string) => `${words} ${plural(words, 'word', 'words')} · ${points} pts`,
  tie: 'It’s a tie!',
  approx: 'one letter off',
  hushed: 'clock frozen',
  rematchCall: 'A rematch has started!',
  rematchJoin: 'Join',
  /** La place libre du salon, qui ouvre la table aux inconnus. */
  seatOpen: 'Tap to open to everyone',
  seatPublic: 'Open to everyone',
  /** Ce qu'un pouvoir a coûté ou rapporté, après son nom : « Esquive · −3 s ». */
  costSeconds: (seconds: number) => `−${seconds} s`,
  free: 'free',
  bonusPoints: (points: number) => `+${points}`,
  outdated: 'A player at this table needs to update Lettre Minute to play duels.',
  /** Les trois temps des règles : le vote, la même partie, le score. */
  tutorial: [
    ['First, a vote', 'Everyone ticks their favourite categories. The ones with the most votes make the game.'],
    ['Same game, same second', 'Everyone gets the same letters and the same categories, in the same order. Your powers come with you.'],
    ['Highest score wins', 'During the game you watch the others’ scores climb. At the end, the recap shows who answered what.'],
  ],
}
